/**
 * Square webhook processing and read-only membership recovery.
 *
 * The route verifies Square's signature before calling this module. Every
 * grant is based on a fresh Square API read, never on the redirect or an
 * unverified payload. Failed/unmatched events remain stored for retry; only a
 * successfully processed event is ACKed.
 */
import { reconcileSquareSubscription, chooseRestorableSubscription } from "./squareBilling";
import type { ModuleKey } from "./entitlements";
import * as square from "./billing.server";

type Db = Awaited<ReturnType<typeof import("./notify.server").adminDb>>;

type Payload = {
  event_id?: string;
  type?: string;
  data?: {
    type?: string;
    id?: string;
    object?: {
      subscription?: square.SquareSubscription;
      invoice?: { id?: string; subscription_id?: string; order_id?: string; status?: string };
    };
  };
};

type ReconcileState = "active" | "pending" | "ambiguous" | "error";

type CheckoutAttempt = {
  id: string;
  team_id: string;
  status: string;
  modules: ModuleKey[];
  plan_variation_id: string;
  billing_owner: string;
  square_customer_id: string | null;
  square_checkout_order_id: string | null;
  square_subscription_id: string | null;
  square_checkout_link_id?: string | null;
  square_checkout_url?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

/** An attempt whose link was never handed to a buyer cannot have been paid.
 * "review" means link creation failed; "creating" counts only once stale so a
 * concurrent start is never retired. */
export function checkoutAttemptNeverIssued(
  attempt: Pick<CheckoutAttempt, "status" | "square_checkout_order_id" | "square_checkout_link_id" | "square_checkout_url" | "updated_at" | "created_at">,
  now = Date.now(),
): boolean {
  if (attempt.square_checkout_link_id || attempt.square_checkout_order_id || attempt.square_checkout_url) return false;
  if (attempt.status === "review") return true;
  if (attempt.status !== "creating") return false;
  const at = Date.parse(attempt.updated_at ?? attempt.created_at ?? "");
  return Number.isFinite(at) && now - at > 2 * 60_000;
}

export type SquareReconcileResult = {
  ok: boolean;
  state: ReconcileState;
  teamId: string | null;
  status: string;
  modules: ModuleKey[];
  reason: string | null;
  subscriptionId: string | null;
  /** Exact Square order evidence that this attempt has no payment. */
  verifiedUnpaid?: boolean;
  attemptId?: string | null;
};

const NO_TEAM = "No CoachSide team matched this Square subscription";
const SUPPORTED = new Set([
  "subscription.created",
  "subscription.updated",
  "invoice.payment_made",
  "invoice.scheduled_charge_failed",
]);

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : "Square reconciliation failed";
}

function uniqueTeam(rows: { team_id: string }[] | null | undefined, source: string): string | null {
  const ids = [...new Set((rows ?? []).map((r) => r.team_id))];
  if (ids.length > 1) throw new Error(`Ambiguous Square match: ${ids.length} teams share ${source}; no team was changed.`);
  return ids[0] ?? null;
}

/** Resolve only durable subscription/order evidence. Customer and email never grant a team match. */
async function resolveTeam(
  db: Db,
  sub: square.SquareSubscription,
  orderHint: string | null,
): Promise<{ teamId: string | null; orderId: string | null; attemptId: string | null }> {
  const [bySub, attemptBySub] = await Promise.all([
    db.from("team_billing").select("team_id").eq("square_subscription_id", sub.id),
    db.from("square_checkout_attempts").select("id, team_id").eq("square_subscription_id", sub.id),
  ]);
  if (bySub.error) throw new Error(`Could not verify Square subscription ownership: ${bySub.error.message}`);
  if (attemptBySub.error) throw new Error(`Could not verify checkout-attempt ownership: ${attemptBySub.error.message}`);
  const direct = uniqueTeam(
    [...((bySub.data ?? []) as { team_id: string }[]), ...((attemptBySub.data ?? []) as { team_id: string }[])],
    "this subscription ID",
  );
  const directAttempt = (attemptBySub.data ?? []) as { id: string; team_id: string }[];
  if (direct) return { teamId: direct, orderId: orderHint, attemptId: directAttempt[0]?.id ?? null };

  // The invoice's real order is more reliable than the draft payment-link order.
  let orderId = orderHint;
  if (!orderId && sub.invoice_ids?.length && process.env["SQUARE_ACCESS_TOKEN"]) {
    const invoiceId = sub.invoice_ids[sub.invoice_ids.length - 1]!;
    orderId = (await square.getInvoice(invoiceId).catch(() => null))?.order_id ?? null;
  }
  if (orderId) {
    const [byOrder, attemptByOrder] = await Promise.all([
      db.from("team_billing").select("team_id").eq("square_checkout_order_id", orderId),
      db.from("square_checkout_attempts").select("id, team_id").eq("square_checkout_order_id", orderId),
    ]);
    if (byOrder.error) throw new Error(`Could not verify Square order ownership: ${byOrder.error.message}`);
    if (attemptByOrder.error) throw new Error(`Could not verify checkout-order ownership: ${attemptByOrder.error.message}`);
    const matched = uniqueTeam(
      [...((byOrder.data ?? []) as { team_id: string }[]), ...((attemptByOrder.data ?? []) as { team_id: string }[])],
      "this order ID",
    );
    const attempt = ((attemptByOrder.data ?? []) as { id: string; team_id: string }[])[0];
    // An unknown order is not permission to fall back to a shared customer.
    return { teamId: matched, orderId, attemptId: attempt?.id ?? null };
  }

  // Preserve the legacy ambiguity guard, but never treat a unique customer or
  // email match as proof that a subscription belongs to that team.
  const variation = sub.plan_variation_id ?? "";
  if (sub.customer_id && variation) {
    const byCustomer = await db
      .from("team_billing")
      .select("team_id")
      .not("square_checkout_link_id", "is", null)
      .is("square_subscription_id", null)
      .eq("square_checkout_variation_id", variation)
      .eq("square_customer_id", sub.customer_id);
    if (byCustomer.error) throw new Error(`Could not check ambiguous Square customer matches: ${byCustomer.error.message}`);
    uniqueTeam(byCustomer.data as { team_id: string }[] | null, "this customer and plan");
  }
  return { teamId: null, orderId, attemptId: null };
}

async function reconcileVerifiedSubscription(
  db: Db,
  sub: square.SquareSubscription,
  context: {
    eventId: string;
    eventType: string;
    orderHint?: string | null;
    expectedTeamId?: string;
    diagnostic?: Record<string, unknown>;
  },
): Promise<SquareReconcileResult> {
  const resolved = await resolveTeam(db, sub, context.orderHint ?? null);
  if (context.expectedTeamId && !resolved.teamId) {
    throw new Error("Square subscription has no verified subscription or order match for this team; no membership was changed.");
  }
  if (context.expectedTeamId && resolved.teamId !== context.expectedTeamId) {
    throw new Error("Square matched a different CoachSide team; no membership was changed.");
  }
  const teamId = resolved.teamId;
  if (!teamId) {
    return {
      ok: false,
      state: "pending",
      teamId: null,
      status: "pending",
      modules: [],
      reason: `${NO_TEAM} (${sub.id}). It remains queued for recovery.`,
      subscriptionId: sub.id,
    };
  }

  const { data: prev, error: prevError } = await db.from("team_billing").select("*").eq("team_id", teamId).maybeSingle();
  if (prevError) throw new Error(prevError.message);
  if (context.expectedTeamId && prev?.square_subscription_id && prev.square_subscription_id !== sub.id) {
    throw new Error("This team already has a different Square subscription; no membership was changed.");
  }

  let reconcilePrev = prev;
  if (resolved.attemptId) {
    const { data: attempt, error: attemptError } = await db
      .from("square_checkout_attempts")
      .select("modules, billing_owner")
      .eq("id", resolved.attemptId)
      .maybeSingle();
    if (attemptError) throw new Error(`Could not read the matched checkout attempt: ${attemptError.message}`);
    if (attempt) {
      reconcilePrev = {
        ...prev,
        pending_modules: (attempt.modules as ModuleKey[]),
        billing_owner: (prev?.billing_owner as string | null) ?? (attempt.billing_owner as string),
      };
    }
  }
  const result = reconcileSquareSubscription({ prev: reconcilePrev, sub, variations: square.variationMap() });
  const now = new Date().toISOString();
  const stamp = {
    last_webhook_at: now,
    last_webhook_event_id: `square:${context.eventId.replace(/^square:/, "")}`,
  };
  if (!result.patch) {
    const reason = result.error ?? "Square reconciliation failed";
    await db.from("team_billing").update({ ...stamp, last_webhook_error: reason }).eq("team_id", teamId);
    return { ok: false, state: "error", teamId, status: prev?.status ?? "free", modules: [], reason, subscriptionId: sub.id };
  }

  const patch: Record<string, unknown> = { ...result.patch, ...stamp };
  if (context.eventType === "invoice.scheduled_charge_failed" && patch["status"] === "active") {
    patch["status"] = "grace";
    patch["last_webhook_error"] = "A renewal payment failed — Square will retry the card.";
  }
  const { error: upErr } = await db
    .from("team_billing")
    .upsert({ team_id: teamId, ...patch } as never, { onConflict: "team_id" });
  if (upErr) throw new Error(upErr.message);

  if (resolved.attemptId) {
    const terminal = ["active", "grace", "past_due", "canceled"].includes(String(patch["status"] ?? ""));
    const { error: attemptError } = await db
      .from("square_checkout_attempts")
      .update({
        square_subscription_id: sub.id,
        status: terminal ? "completed" : "open",
        last_error: result.error,
        updated_at: now,
      })
      .eq("id", resolved.attemptId);
    if (attemptError) throw new Error(`Could not update Square checkout attempt: ${attemptError.message}`);
  }

  const owner = (reconcilePrev?.billing_owner as string | null) ?? null;
  if (owner && patch["status"] === "active" && prev?.status !== "active") {
    await db.from("product_activity_events").insert({ user_id: owner, event_type: "paid_active", team_id: teamId });
  }
  if (owner && patch["status"] === "canceled" && prev?.status !== "canceled") {
    await db.from("product_activity_events").insert({ user_id: owner, event_type: "cancel", team_id: teamId });
  }

  const status = String(patch["status"] ?? prev?.status ?? "free");
  const active = ["active", "grace", "past_due"].includes(status);
  return {
    ok: active || status === "canceled",
    state: active ? "active" : status === "canceled" ? "error" : "pending",
    teamId,
    status,
    modules: (patch["modules"] as ModuleKey[] | undefined) ?? [],
    reason: result.error,
    subscriptionId: sub.id,
  };
}

async function subscriptionForEvent(obj: NonNullable<NonNullable<Payload["data"]>["object"]>): Promise<{
  sub: square.SquareSubscription;
  orderId: string | null;
  diagnostic: Record<string, unknown>;
}> {
  if (!process.env["SQUARE_ACCESS_TOKEN"]) throw new Error("Square server credentials are not configured; the event remains queued.");

  let invoice = obj.invoice ?? null;
  // Invoice webhooks often omit subscription_id. Re-read by invoice ID rather
  // than acknowledging an event that could not grant anything.
  if (invoice?.id) {
    const fresh = await square.getInvoice(invoice.id);
    if (fresh) invoice = { ...invoice, ...fresh };
  }
  const subId = obj.subscription?.id ?? invoice?.subscription_id ?? null;
  if (!subId) {
    throw new Error(
      invoice?.id
        ? `Square invoice ${invoice.id} has no subscription ID after re-fetch; the event remains queued.`
        : "Square event has no subscription or invoice ID; the event remains queued.",
    );
  }
  const { sub } = await square.getSubscription(subId);
  if (!sub.id) throw new Error("Square subscription could not be read; the event remains queued.");
  return {
    sub,
    orderId: invoice?.order_id ?? null,
    diagnostic: {
      objectId: obj.subscription?.id ?? invoice?.id ?? null,
      invoiceId: invoice?.id ?? null,
      invoiceStatus: invoice?.status ?? null,
      orderId: invoice?.order_id ?? null,
      subscriptionStatus: sub.status ?? null,
      planVariationId: sub.plan_variation_id ?? null,
    },
  };
}

export async function processSquareWebhook(raw: string): Promise<Response> {
  let payload: Payload;
  try {
    payload = JSON.parse(raw) as Payload;
  } catch {
    return new Response("Bad payload", { status: 400 });
  }
  const eventId = payload.event_id;
  const type = payload.type ?? "unknown";
  if (!eventId) return new Response("Missing event id", { status: 400 });
  const key = `square:${eventId}`;

  const { adminDb } = await import("./notify.server");
  const db = await adminDb();
  let { data: existing } = await db.from("billing_webhook_events").select("*").eq("event_id", key).maybeSingle();
  if (existing?.processed) return new Response("ok (already processed)");

  if (!existing) {
    const { error: insertError } = await db.from("billing_webhook_events").insert({
      event_id: key,
      provider: "square",
      event_type: type,
      livemode: square.squareEnvironment() === "production",
    });
    if (insertError) {
      // Only a unique conflict is a duplicate. Every other insert error is a
      // real failure and must not be ACKed as though the event had succeeded.
      if (insertError.code !== "23505") {
        console.error("Square webhook insert failed", insertError.message);
        return new Response("Could not record webhook", { status: 500 });
      }
      const again = await db.from("billing_webhook_events").select("*").eq("event_id", key).maybeSingle();
      existing = again.data;
      if (existing?.processed) return new Response("ok (already processed)");
    }
  }

  const attempt = ((existing?.attempt_count as number | null) ?? 0) + 1;
  await db
    .from("billing_webhook_events")
    .update({ attempt_count: attempt, last_attempt_at: new Date().toISOString(), error: null })
    .eq("event_id", key);

  if (!SUPPORTED.has(type)) {
    await db
      .from("billing_webhook_events")
      .update({ processed: true, processed_at: new Date().toISOString(), diagnostic: { ignored: true, reason: "Unsupported event type" } })
      .eq("event_id", key);
    return new Response("ok (ignored unsupported event)");
  }

  let teamId: string | null = null;
  let diagnostic: Record<string, unknown> = {};
  let subscriptionId: string | null = null;
  let orderId: string | null = null;
  let customerId: string | null = null;
  try {
    const obj = payload.data?.object ?? {};
    subscriptionId = obj.subscription?.id ?? obj.invoice?.subscription_id ?? null;
    orderId = obj.invoice?.order_id ?? null;
    diagnostic = {
      objectId: obj.subscription?.id ?? obj.invoice?.id ?? null,
      invoiceId: obj.invoice?.id ?? null,
      invoiceStatus: obj.invoice?.status ?? null,
      orderId,
    };
    const loaded = await subscriptionForEvent(obj);
    const { sub } = loaded;
    subscriptionId = sub.id;
    customerId = sub.customer_id ?? null;
    orderId = loaded.orderId;
    diagnostic = { ...diagnostic, ...loaded.diagnostic };
    const result = await reconcileVerifiedSubscription(db, sub, {
      eventId,
      eventType: type,
      orderHint: loaded.orderId,
      diagnostic,
    });
    teamId = result.teamId;
    if (!result.ok || !result.teamId) throw new Error(result.reason ?? "Square membership is still pending");

    await db
      .from("billing_webhook_events")
      .update({
        processed: true,
        processed_at: new Date().toISOString(),
        error: result.reason,
        team_id: teamId,
        square_object_id: String(diagnostic["objectId"] ?? "") || null,
        square_subscription_id: subscriptionId,
        square_order_id: orderId,
        square_customer_id: customerId,
        diagnostic,
      })
      .eq("event_id", key);
    return new Response("ok");
  } catch (e) {
    const message = messageOf(e);
    console.error("Square webhook failed", type, message);
    // Keep the event and its safe Square IDs. A duplicate delivery retries this
    // row; nothing is deleted and no false success is returned.
    await db
      .from("billing_webhook_events")
      .update({
        processed: false,
        processed_at: null,
        error: message,
        team_id: teamId,
        square_object_id: String(diagnostic["objectId"] ?? "") || null,
        square_subscription_id: subscriptionId,
        square_order_id: orderId,
        square_customer_id: customerId,
        diagnostic,
      })
      .eq("event_id", key);
    if (teamId) {
      await db.from("team_billing").update({ last_webhook_at: new Date().toISOString(), last_webhook_error: message }).eq("team_id", teamId);
    }
    return new Response(message, { status: 409 });
  }
}

/**
 * Authenticated recovery for one known event. Older rows without a Square
 * subscription ID cannot be guessed; the owner gets an explicit diagnostic.
 */
export async function retrySquareWebhookEvent(eventId: string): Promise<SquareReconcileResult> {
  const { adminDb } = await import("./notify.server");
  const db = await adminDb();
  const key = eventId.startsWith("square:") ? eventId : `square:${eventId}`;
  const { data: event } = await db.from("billing_webhook_events").select("*").eq("event_id", key).maybeSingle();
  if (!event) throw new Error("Square webhook event was not found.");
  if (event.processed) {
    return { ok: true, state: "active", teamId: event.team_id, status: "active", modules: [], reason: null, subscriptionId: event.square_subscription_id };
  }
  const attempt = ((event.attempt_count as number | null) ?? 0) + 1;
  try {
    let subscriptionId = event.square_subscription_id as string | null;
    let orderHint = event.square_order_id as string | null;
    let invoiceStatus: string | null = null;
    if (!subscriptionId && event.square_object_id && String(event.event_type).startsWith("invoice.")) {
      const invoice = await square.getInvoice(event.square_object_id);
      subscriptionId = invoice?.subscription_id ?? null;
      orderHint = invoice?.order_id ?? orderHint;
      invoiceStatus = invoice?.status ?? null;
    }
    if (!subscriptionId) {
      const reason = "This older event has no recoverable Square subscription ID. Reconcile its pending checkout instead.";
      await db.from("billing_webhook_events").update({ error: reason, last_attempt_at: new Date().toISOString(), attempt_count: attempt }).eq("event_id", key);
      return { ok: false, state: "error", teamId: event.team_id, status: "pending", modules: [], reason, subscriptionId: null };
    }

    const { sub } = await square.getSubscription(subscriptionId);
    const result = await reconcileVerifiedSubscription(db, sub, {
      eventId: key,
      eventType: event.event_type,
      orderHint,
    });
    await db
      .from("billing_webhook_events")
      .update({
        attempt_count: attempt,
        last_attempt_at: new Date().toISOString(),
        processed: result.ok,
        processed_at: result.ok ? new Date().toISOString() : null,
        error: result.reason,
        team_id: result.teamId,
        square_customer_id: sub.customer_id ?? null,
        square_subscription_id: subscriptionId,
        square_order_id: orderHint,
        diagnostic: { subscriptionStatus: sub.status ?? null, planVariationId: sub.plan_variation_id ?? null, invoiceStatus, recoveredBy: "owner" },
      })
      .eq("event_id", key);
    return result;
  } catch (e) {
    const reason = messageOf(e);
    await db.from("billing_webhook_events").update({ attempt_count: attempt, last_attempt_at: new Date().toISOString(), processed: false, error: reason }).eq("event_id", key);
    return { ok: false, state: "error", teamId: event.team_id, status: "pending", modules: [], reason, subscriptionId: event.square_subscription_id ?? null };
  }
}

/**
 * Read-only Square lookup + idempotent reconciliation. Exact attempt/order
 * evidence wins over shared-customer searches; uncertain payments stay queued.
 */
export async function restoreSquareTeamBilling(teamId: string, requestedAttemptId?: string): Promise<SquareReconcileResult> {
  const { adminDb } = await import("./notify.server");
  const db = await adminDb();
  const { data: row, error: rowError } = await db.from("team_billing").select("*").eq("team_id", teamId).maybeSingle();
  if (rowError) throw new Error(`Could not read team billing: ${rowError.message}`);
  const { data: attemptData, error: attemptReadError } = await db
    .from("square_checkout_attempts")
    .select("*")
    .eq("team_id", teamId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (attemptReadError) throw new Error(`Could not read Square checkout attempts: ${attemptReadError.message}`);
  const attempts = (attemptData ?? []) as CheckoutAttempt[];
  if (requestedAttemptId && !attempts.some((attempt) => attempt.id === requestedAttemptId)) {
    return { ok: false, state: "error", teamId, status: row?.status ?? "free", modules: [], reason: "This checkout return does not belong to the selected team.", subscriptionId: null };
  }
  const attempt = requestedAttemptId
    ? attempts.find((candidate) => candidate.id === requestedAttemptId) ?? null
    : attempts.find((candidate) => ["creating", "open", "review"].includes(candidate.status)) ?? null;
  const liveStoredSubscription = !!row?.square_subscription_id && ["active", "grace", "past_due", "pending"].includes(row.status ?? "free");
  if (!attempt && !row?.square_checkout_link_id && !liveStoredSubscription) {
    return { ok: false, state: "pending", teamId, status: row?.status ?? "free", modules: [], reason: "No Square checkout is waiting for this team.", subscriptionId: null, attemptId: null };
  }

  try {
    let sub: square.SquareSubscription | null = null;
    let orderId = attempt?.square_checkout_order_id ?? row?.square_checkout_order_id ?? null;
    let verifiedUnpaid = false;
    let orderCheckError: unknown = null;
    const subscriptionId = (liveStoredSubscription ? row?.square_subscription_id : null) ?? attempt?.square_subscription_id ?? null;
    const customerId = row?.square_customer_id ?? attempt?.square_customer_id ?? null;
    const variation = attempt?.plan_variation_id ?? row?.square_checkout_variation_id ?? row?.square_plan_variation_id ?? null;
    // A stored checkout order is not evidence that a newly found subscription
    // belongs to it. Only a direct subscription link or its invoice can supply that proof.
    let verifiedSubscriptionOrderId = subscriptionId ? orderId : null;

    if (subscriptionId) {
      sub = (await square.getSubscription(subscriptionId)).sub;
    } else {
      if (orderId) {
        try {
          const order = await square.getOrder(orderId);
          verifiedUnpaid = order?.state?.toUpperCase() === "OPEN" && (order.tenders ?? []).length === 0;
        } catch (error) {
          orderCheckError = error;
        }
      }

      // A proven-unpaid exact order needs no customer-wide guess. Otherwise,
      // inspect subscriptions and prefer exact invoice/order evidence.
      if (!verifiedUnpaid && customerId) {
        let found: square.SquareSubscription[];
        try {
          found = await square.searchSubscriptions({ customerId });
        } catch (error) {
          if (orderCheckError) throw new Error(`Square could not verify this checkout: ${messageOf(orderCheckError)}; ${messageOf(error)}`);
          throw error;
        }
        const ids = found.map((candidate) => candidate.id).filter(Boolean);
        const linked = ids.length
          ? await db.from("team_billing").select("team_id, square_subscription_id").in("square_subscription_id", ids).limit(1000)
          : { data: [], error: null };
        if (linked.error) throw new Error(`Could not verify Square subscription ownership: ${linked.error.message}`);
        if ((linked.data?.length ?? 0) >= 1000) throw new Error("Square subscription ownership lookup exceeded its safe limit; no membership was changed.");
        const linkedRows = (linked.data ?? []) as { team_id: string; square_subscription_id: string | null }[];
        const otherTeamIds = new Set(
          linkedRows.filter((billing) => billing.team_id !== teamId).map((billing) => billing.square_subscription_id),
        );
        const candidates = found.filter((candidate) => !otherTeamIds.has(candidate.id));
        if (candidates.length > 12) throw new Error("Too many unlinked Square subscriptions require review; no membership was changed.");

        const evidenced: { candidate: square.SquareSubscription; teamId: string | null; orderId: string | null }[] = [];
        for (const candidate of candidates) {
          const resolved = await resolveTeam(db, candidate, null);
          evidenced.push({ candidate, teamId: resolved.teamId, orderId: resolved.orderId });
        }
        const own = evidenced.filter((candidate) => candidate.teamId === teamId);
        if (own.length > 1) {
          return { ok: false, state: "ambiguous", teamId, status: row?.status ?? "free", modules: [], reason: "More than one Square subscription has this team's exact order evidence. No team was changed.", subscriptionId: null, attemptId: attempt?.id ?? null };
        }
        if (own.length === 1) {
          sub = own[0]!.candidate;
          orderId = own[0]!.orderId ?? orderId;
          verifiedSubscriptionOrderId = own[0]!.orderId;
        } else {
          const unassigned = evidenced.filter((candidate) => !candidate.teamId).map((candidate) => candidate.candidate);
          const choice = chooseRestorableSubscription(unassigned, variation);
          if (choice.state === "ambiguous") {
            return { ok: false, state: "ambiguous", teamId, status: row?.status ?? "free", modules: [], reason: "More than one unverified Square subscription matches this customer and plan. No team was changed.", subscriptionId: null, attemptId: attempt?.id ?? null };
          }
          sub = choice.subscription;
        }
      }
    }

    if (!sub && attempt && !requestedAttemptId && checkoutAttemptNeverIssued(attempt)) verifiedUnpaid = true;
    if (!sub) {
      return {
        ok: false,
        state: "pending",
        teamId,
        status: row?.status ?? "free",
        modules: [],
        reason: verifiedUnpaid
          ? "Square confirms this checkout has no payment. Its existing link can be reused safely."
          : "Square has not reported a verified paid subscription for this checkout yet. No new checkout was created.",
        subscriptionId: null,
        verifiedUnpaid,
        attemptId: attempt?.id ?? null,
      };
    }

    let invoiceStatus: string | null = null;
    const invoiceId = sub.invoice_ids?.[sub.invoice_ids.length - 1];
    if (invoiceId && !verifiedSubscriptionOrderId) {
      const invoice = await square.getInvoice(invoiceId).catch(() => null);
      invoiceStatus = invoice?.status ?? null;
      verifiedSubscriptionOrderId = invoice?.order_id ?? null;
    }
    const result = await reconcileVerifiedSubscription(db, sub, {
      eventId: `restore-${teamId}`,
      eventType: "membership.restore",
      expectedTeamId: teamId,
      orderHint: verifiedSubscriptionOrderId,
      diagnostic: { invoiceId: invoiceId ?? null, invoiceStatus, recoveredBy: "coach" },
    });
    return { ...result, attemptId: attempt?.id ?? null, verifiedUnpaid };
  } catch (e) {
    const reason = messageOf(e);
    const { error: logError } = await db.from("team_billing").update({ last_webhook_at: new Date().toISOString(), last_webhook_error: reason }).eq("team_id", teamId);
    if (logError) console.error("Could not record Square recovery error", logError.message);
    return { ok: false, state: reason.startsWith("Ambiguous") ? "ambiguous" : "error", teamId, status: row?.status ?? "free", modules: [], reason, subscriptionId: null, attemptId: attempt?.id ?? null };
  }
}

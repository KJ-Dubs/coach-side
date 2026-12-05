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

export type SquareReconcileResult = {
  ok: boolean;
  state: ReconcileState;
  teamId: string | null;
  status: string;
  modules: ModuleKey[];
  reason: string | null;
  subscriptionId: string | null;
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

/** Resolve only an exact, unique existing-checkout match. Never guess across teams. */
async function resolveTeam(
  db: Db,
  sub: square.SquareSubscription,
  orderHint: string | null,
): Promise<{ teamId: string | null; orderId: string | null }> {
  const bySub = await db.from("team_billing").select("team_id").eq("square_subscription_id", sub.id);
  const direct = uniqueTeam(bySub.data as { team_id: string }[] | null, "this subscription ID");
  if (direct) return { teamId: direct, orderId: orderHint };

  // The invoice's real order is more reliable than the draft payment-link order.
  let orderId = orderHint;
  if (!orderId && sub.invoice_ids?.length && process.env["SQUARE_ACCESS_TOKEN"]) {
    const invoiceId = sub.invoice_ids[sub.invoice_ids.length - 1]!;
    orderId = (await square.getInvoice(invoiceId).catch(() => null))?.order_id ?? null;
  }
  if (orderId) {
    const byOrder = await db.from("team_billing").select("team_id").eq("square_checkout_order_id", orderId);
    const matched = uniqueTeam(byOrder.data as { team_id: string }[] | null, "this order ID");
    if (matched) return { teamId: matched, orderId };
  }

  const variation = sub.plan_variation_id ?? "";
  const open = () =>
    db
      .from("team_billing")
      .select("team_id, billing_owner")
      .not("square_checkout_link_id", "is", null)
      .is("square_subscription_id", null)
      .eq("square_checkout_variation_id", variation);

  if (sub.customer_id && variation) {
    const byCustomer = await open().eq("square_customer_id", sub.customer_id);
    const matched = uniqueTeam(byCustomer.data as { team_id: string }[] | null, "this customer and plan");
    if (matched) return { teamId: matched, orderId };
  }

  // A checkout can create a different Square customer. Email is only a final
  // fallback and still requires exactly one open checkout for this exact plan.
  if (sub.customer_id && variation && process.env["SQUARE_ACCESS_TOKEN"]) {
    const email = await square.getCustomerEmail(sub.customer_id).catch(() => null);
    if (email) {
      const { data: people } = await db.from("profiles").select("id").ilike("email", email);
      const ids = ((people ?? []) as { id: string }[]).map((p) => p.id);
      if (ids.length) {
        const byEmail = await open().in("billing_owner", ids);
        const matched = uniqueTeam(byEmail.data as { team_id: string }[] | null, "this email and plan");
        if (matched) return { teamId: matched, orderId };
      }
    }
  }
  return { teamId: null, orderId };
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
  if (context.expectedTeamId && resolved.teamId && resolved.teamId !== context.expectedTeamId) {
    throw new Error("Square matched a different CoachSide team; no membership was changed.");
  }
  const teamId = context.expectedTeamId ?? resolved.teamId;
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

  const result = reconcileSquareSubscription({ prev, sub, variations: square.variationMap() });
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

  const owner = (prev?.billing_owner as string | null) ?? null;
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
 * Read-only Square lookup + idempotent team_billing reconciliation. This never
 * creates a checkout, customer, subscription, invoice, payment or cancellation.
 */
export async function restoreSquareTeamBilling(teamId: string): Promise<SquareReconcileResult> {
  const { adminDb } = await import("./notify.server");
  const db = await adminDb();
  const { data: row } = await db.from("team_billing").select("*").eq("team_id", teamId).maybeSingle();
  if (!row) {
    return { ok: false, state: "pending", teamId, status: "free", modules: [], reason: "No Square checkout is waiting for this team.", subscriptionId: null };
  }

  try {
    let sub: square.SquareSubscription | null = null;
    if (row.square_subscription_id) {
      sub = (await square.getSubscription(row.square_subscription_id)).sub;
    } else if (row.square_customer_id) {
      const found = await square.searchSubscriptions({ customerId: row.square_customer_id });
      // A coach's Square customer is shared across teams. Subscriptions already
      // assigned to another team are not candidates for this pending checkout.
      // Exclude them before uniqueness checks, but keep unlinked candidates
      // subject to the existing ambiguity and verified team-match guards.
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
      const choice = chooseRestorableSubscription(candidates, row.square_checkout_variation_id ?? row.square_plan_variation_id ?? null);
      if (choice.state === "ambiguous") {
        return { ok: false, state: "ambiguous", teamId, status: row.status ?? "free", modules: [], reason: "More than one Square subscription matches this customer and plan. No team was changed.", subscriptionId: null };
      }
      sub = choice.subscription;
    }
    if (!sub) {
      return {
        ok: false,
        state: "pending",
        teamId,
        status: row.status ?? "free",
        modules: [],
        reason: "Square has not reported a paid subscription for this checkout yet. No new checkout was created.",
        subscriptionId: null,
      };
    }

    let invoiceStatus: string | null = null;
    let orderId: string | null = null;
    const invoiceId = sub.invoice_ids?.[sub.invoice_ids.length - 1];
    if (invoiceId) {
      const invoice = await square.getInvoice(invoiceId).catch(() => null);
      invoiceStatus = invoice?.status ?? null;
      orderId = invoice?.order_id ?? null;
    }
    const result = await reconcileVerifiedSubscription(db, sub, {
      eventId: `restore-${teamId}`,
      eventType: "membership.restore",
      expectedTeamId: teamId,
      orderHint: orderId,
      diagnostic: { invoiceId: invoiceId ?? null, invoiceStatus, recoveredBy: "coach" },
    });
    return result;
  } catch (e) {
    const reason = messageOf(e);
    await db.from("team_billing").update({ last_webhook_at: new Date().toISOString(), last_webhook_error: reason }).eq("team_id", teamId);
    return { ok: false, state: reason.startsWith("Ambiguous") ? "ambiguous" : "error", teamId, status: row.status ?? "free", modules: [], reason, subscriptionId: null };
  }
}

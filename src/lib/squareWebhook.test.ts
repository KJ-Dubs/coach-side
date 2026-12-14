import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  getInvoice: vi.fn(),
  getCustomerEmail: vi.fn(),
  searchSubscriptions: vi.fn(),
  getOrder: vi.fn(),
  findOrCreateCustomer: vi.fn(),
  createSubscriptionCheckout: vi.fn(),
}));

vi.mock("./billing.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./billing.server")>();
  return {
    ...actual,
    getSubscription: mocks.getSubscription,
    getInvoice: mocks.getInvoice,
    getCustomerEmail: mocks.getCustomerEmail,
    searchSubscriptions: mocks.searchSubscriptions,
    getOrder: mocks.getOrder,
    findOrCreateCustomer: mocks.findOrCreateCustomer,
    createSubscriptionCheckout: mocks.createSubscriptionCheckout,
    squareConfig: () => ({ configured: true, reason: null, missing: [] }),
    squareEnvironment: () => "production",
    variationMap: () => ({ single: "VAR_SINGLE", duo: "VAR_DUO", complete: "VAR_COMPLETE" }),
  };
});

const dbState = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("./notify.server", () => ({ adminDb: async () => dbState.current }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => (dbState.current as { from: (table: string) => unknown }).from(table) },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (rpcOrHandler: unknown, serverHandler?: unknown) => serverHandler ?? rpcOrHandler,
    };
    return builder;
  },
}));

import { processSquareWebhook, restoreSquareTeamBilling } from "./squareWebhook.server";
import { startTeamCheckout, type CheckoutResult } from "./billing.functions";

type Row = any;
type Result = { data: any; error: any };

const ALL = ["playbook_plus", "gameday_plus", "team_hub_plus"];
const state = {
  event: null as Row | null,
  billing: [] as Row[],
  attempts: [] as Row[],
  profiles: [] as Row[],
  activities: [] as Row[],
  insertError: null as Row | null,
  upserts: 0,
  ownershipError: null as Row | null,
};

class FakeQuery implements PromiseLike<Result> {
  private filters: { field: string; value: any }[] = [];
  private predicates: ((row: Row) => boolean)[] = [];

  constructor(private table: string) {}

  select(_columns?: string) { return this; }
  limit(_count: number) { return this; }
  order(_field: string, _options?: { ascending?: boolean }) { return this; }
  eq(field: string, value: any) { this.filters.push({ field, value }); return this; }
  in(field: string, values: any[]) { this.filters.push({ field, value: values }); return this; }
  not(field: string, _op: string, value: any) { this.predicates.push((row) => value === null ? row[field] != null : row[field] !== value); return this; }
  is(field: string, value: any) { this.predicates.push((row) => value === null ? row[field] == null : row[field] === value); return this; }
  ilike(_field: string, _value: string) { return this; }

  private rows(): Row[] {
    let rows: Row[];
    if (this.table === "team_billing") rows = state.billing;
    else if (this.table === "square_checkout_attempts") rows = state.attempts;
    else if (this.table === "profiles") rows = state.profiles;
    else if (this.table === "billing_webhook_events") rows = state.event ? [state.event] : [];
    else rows = [];
    return rows.filter((row) => this.predicates.every((predicate) => predicate(row)) && this.filters.every(({ field, value }) =>
      Array.isArray(value) ? value.includes(row[field]) : row[field] === value,
    ));
  }

  async maybeSingle(): Promise<Result> { return { data: this.rows()[0] ?? null, error: null }; }

  then(onFulfilled?: any, onRejected?: any): PromiseLike<any> {
    if (this.table === "team_billing" && state.ownershipError && this.filters.some((filter) => filter.field === "square_subscription_id" && Array.isArray(filter.value))) {
      return Promise.resolve({ data: null, error: state.ownershipError }).then(onFulfilled, onRejected);
    }
    return Promise.resolve({ data: this.rows(), error: null }).then(onFulfilled, onRejected);
  }

  async insert(row: Row): Promise<Result> {
    if (this.table === "billing_webhook_events") {
      if (state.insertError) return { data: null, error: state.insertError };
      if (state.event?.event_id === row.event_id) return { data: null, error: { code: "23505", message: "duplicate" } };
      state.event = { processed: false, attempt_count: 0, ...row };
      return { data: row, error: null };
    }
    if (this.table === "square_checkout_attempts") {
      const openConflict = ["creating", "open", "review"].includes(row.status) && state.attempts.some((attempt) => attempt.team_id === row.team_id && ["creating", "open", "review"].includes(attempt.status));
      const idConflict = ["square_checkout_link_id", "square_checkout_order_id", "square_subscription_id"].some((field) => row[field] && state.attempts.some((attempt) => attempt[field] === row[field]));
      if (openConflict || idConflict) return { data: null, error: { code: "23505", message: "duplicate checkout attempt" } };
      state.attempts.push({ created_at: new Date().toISOString(), ...row });
      return { data: row, error: null };
    }
    if (this.table === "product_activity_events") state.activities.push(row);
    return { data: row, error: null };
  }

  update(patch: Row) {
    return {
      eq: async (field: string, value: any): Promise<Result> => {
        if (this.table === "billing_webhook_events" && state.event?.[field] === value) {
          state.event = { ...state.event, ...patch };
        }
        if (this.table === "team_billing") {
          state.billing = state.billing.map((row) => row[field] === value ? { ...row, ...patch } : row);
        }
        if (this.table === "square_checkout_attempts") {
          state.attempts = state.attempts.map((row) => row[field] === value ? { ...row, ...patch } : row);
        }
        return { data: null, error: null };
      },
    };
  }

  async upsert(row: Row): Promise<Result> {
    state.upserts += 1;
    const index = state.billing.findIndex((x) => x.team_id === row.team_id);
    if (index >= 0) state.billing[index] = { ...state.billing[index], ...row };
    else state.billing.push(row);
    return { data: row, error: null };
  }
}

function pendingTeam(teamId = "team-a") {
  return {
    team_id: teamId,
    status: "free",
    modules: [],
    pending_modules: [...ALL],
    billing_owner: `owner-${teamId}`,
    square_customer_id: "cust-1",
    square_checkout_link_id: `link-${teamId}`,
    square_checkout_order_id: `order-${teamId}`,
    square_checkout_variation_id: "VAR_COMPLETE",
    square_subscription_id: null,
  };
}

function activeSub() {
  return {
    id: "sub-1",
    status: "ACTIVE",
    plan_variation_id: "VAR_COMPLETE",
    customer_id: "cust-1",
    charged_through_date: "2027-01-01",
    invoice_ids: [],
  };
}

const savedEnv = { ...process.env };

beforeEach(() => {
  process.env["SQUARE_ACCESS_TOKEN"] = "test-token";
  state.event = null;
  state.billing = [pendingTeam()];
  state.attempts = [];
  state.profiles = [];
  state.activities = [];
  state.insertError = null;
  state.upserts = 0;
  state.ownershipError = null;
  dbState.current = { from: (table: string) => new FakeQuery(table) };
  mocks.getSubscription.mockReset().mockResolvedValue({ sub: activeSub(), actions: [] });
  mocks.getInvoice.mockReset();
  mocks.getCustomerEmail.mockReset().mockResolvedValue(null);
  mocks.searchSubscriptions.mockReset().mockResolvedValue([activeSub()]);
  mocks.getOrder.mockReset().mockResolvedValue(null);
  mocks.findOrCreateCustomer.mockReset().mockResolvedValue("cust-1");
  mocks.createSubscriptionCheckout.mockReset().mockResolvedValue({ id: "link-b", url: "https://square.link/u/team-b", orderId: "order-b" });
});

afterEach(() => {
  process.env = { ...savedEnv };
});

describe("Square webhook durable retry and idempotency", () => {
  it("retries an unprocessed duplicate, activates Complete once, then ACKs later duplicates", async () => {
    state.event = { event_id: "square:event-1", event_type: "subscription.created", processed: false, attempt_count: 0 };
    mocks.getSubscription.mockResolvedValue({ sub: { ...activeSub(), invoice_ids: ["inv-1"] }, actions: [] });
    mocks.getInvoice.mockResolvedValue({ id: "inv-1", status: "PAID", order_id: "order-team-a" });
    const raw = JSON.stringify({ event_id: "event-1", type: "subscription.created", data: { object: { subscription: { id: "sub-1" } } } });

    const first = await processSquareWebhook(raw);
    expect(first.status).toBe(200);
    expect(state.event?.processed).toBe(true);
    expect(state.billing[0]?.status).toBe("active");
    expect(state.billing[0]?.modules).toEqual(ALL);
    expect(state.billing[0]?.square_subscription_id).toBe("sub-1");
    expect(state.upserts).toBe(1);

    const duplicate = await processSquareWebhook(raw);
    expect(duplicate.status).toBe(200);
    expect(await duplicate.text()).toContain("already processed");
    expect(state.upserts).toBe(1);
    expect(mocks.getSubscription).toHaveBeenCalledTimes(1);
  });

  it("does not ACK a non-duplicate event insert error", async () => {
    state.insertError = { code: "42501", message: "permission denied" };
    const raw = JSON.stringify({ event_id: "event-2", type: "subscription.created", data: { object: { subscription: { id: "sub-1" } } } });
    const response = await processSquareWebhook(raw);
    expect(response.status).toBe(500);
    expect(mocks.getSubscription).not.toHaveBeenCalled();
  });

  it("re-fetches an invoice without a subscription id, stays queued, then succeeds on retry", async () => {
    mocks.getInvoice
      .mockResolvedValueOnce({ id: "inv-1", status: "PAID", order_id: "order-team-a" })
      .mockResolvedValueOnce({ id: "inv-1", status: "PAID", order_id: "order-team-a", subscription_id: "sub-1" });
    const raw = JSON.stringify({ event_id: "event-3", type: "invoice.payment_made", data: { object: { invoice: { id: "inv-1" } } } });

    const failed = await processSquareWebhook(raw);
    expect(failed.status).toBe(409);
    expect(state.event?.processed).toBe(false);
    expect(state.event?.square_object_id).toBe("inv-1");
    expect(state.event?.error).toContain("no subscription ID");

    const retry = await processSquareWebhook(raw);
    expect(retry.status).toBe(200);
    expect(state.event?.processed).toBe(true);
    expect(state.event?.square_subscription_id).toBe("sub-1");
    expect(state.billing[0]?.status).toBe("active");
  });

  it("refuses an ambiguous customer/plan match and changes neither team", async () => {
    state.billing = [pendingTeam("team-a"), pendingTeam("team-b")];
    state.event = { event_id: "square:event-4", event_type: "subscription.created", processed: false, attempt_count: 0 };
    const raw = JSON.stringify({ event_id: "event-4", type: "subscription.created", data: { object: { subscription: { id: "sub-1" } } } });
    const response = await processSquareWebhook(raw);
    expect(response.status).toBe(409);
    expect(state.event?.processed).toBe(false);
    expect(state.event?.error).toContain("Ambiguous Square match");
    expect(state.upserts).toBe(0);
    expect(state.billing.every((row) => row.status === "free")).toBe(true);
  });
});

describe("Restore Membership", () => {
  it("keeps a second team's abandoned checkout pending when the shared customer only pays for another team", async () => {
    state.billing = [
      { ...pendingTeam("team-a"), status: "active", modules: [...ALL], square_subscription_id: "sub-1" },
      pendingTeam("team-b"),
    ];
    const before = structuredClone(state.billing);
    const result = await restoreSquareTeamBilling("team-b");
    expect(result.state).toBe("pending");
    expect(result.subscriptionId).toBeNull();
    expect(state.billing).toEqual(before);
    expect(state.upserts).toBe(0);
  });

  it("restores the second team's unlinked subscription without treating another team's paid plan as ambiguous", async () => {
    state.billing = [
      { ...pendingTeam("team-a"), status: "active", modules: [...ALL], square_subscription_id: "sub-1" },
      pendingTeam("team-b"),
    ];
    const firstTeam = structuredClone(state.billing[0]);
    mocks.searchSubscriptions.mockResolvedValueOnce([activeSub(), { ...activeSub(), id: "sub-2", invoice_ids: ["inv-b"] }]);
    mocks.getInvoice.mockResolvedValueOnce({ id: "inv-b", status: "PAID", order_id: "order-team-b" });
    const result = await restoreSquareTeamBilling("team-b");
    expect(result.state).toBe("active");
    expect(result.subscriptionId).toBe("sub-2");
    expect(state.billing[1]?.modules).toEqual(ALL);
    expect(state.billing[0]).toEqual(firstTeam);
    expect(state.upserts).toBe(1);
  });

  it("still blocks checkout recovery when two unlinked subscriptions could belong to the team", async () => {
    mocks.searchSubscriptions.mockResolvedValueOnce([activeSub(), { ...activeSub(), id: "sub-2" }]);
    const result = await restoreSquareTeamBilling("team-a");
    expect(result.state).toBe("ambiguous");
    expect(state.upserts).toBe(0);
  });

  it("fails closed when subscription ownership cannot be read", async () => {
    state.ownershipError = { message: "ownership read unavailable" };
    const result = await restoreSquareTeamBilling("team-a");
    expect(result.state).toBe("error");
    expect(result.reason).toContain("Could not verify Square subscription ownership");
    expect(state.upserts).toBe(0);
  });

  it("stays pending when Square has no subscription and does not create a replacement", async () => {
    mocks.searchSubscriptions.mockResolvedValueOnce([]);
    const result = await restoreSquareTeamBilling("team-a");
    expect(result.state).toBe("pending");
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("No new checkout was created");
    expect(state.upserts).toBe(0);
  });

  it("verifies and restores the existing paid Complete subscription without creating checkout", async () => {
    mocks.searchSubscriptions.mockResolvedValueOnce([{ ...activeSub(), invoice_ids: ["inv-a"] }]);
    mocks.getInvoice.mockResolvedValueOnce({ id: "inv-a", status: "PAID", order_id: "order-team-a" });
    const result = await restoreSquareTeamBilling("team-a");
    expect(result.state).toBe("active");
    expect(result.modules).toEqual(ALL);
    expect(mocks.searchSubscriptions).toHaveBeenCalledWith({ customerId: "cust-1" });
    expect(state.billing[0]?.square_subscription_id).toBe("sub-1");
    expect(state.upserts).toBe(1);
  });

  it("uses Team B's exact invoice order instead of blocking on other unlinked customer subscriptions", async () => {
    state.billing = [
      { ...pendingTeam("team-a"), status: "active", modules: [...ALL], billing_provider: "square", square_subscription_id: "sub-a" },
      pendingTeam("team-b"),
    ];
    mocks.searchSubscriptions.mockResolvedValueOnce([
      { ...activeSub(), id: "sub-a" },
      { ...activeSub(), id: "sub-b", invoice_ids: ["inv-b"] },
      { ...activeSub(), id: "sub-unrelated" },
    ]);
    mocks.getInvoice.mockResolvedValueOnce({ id: "inv-b", status: "PAID", order_id: "order-team-b" });

    const result = await restoreSquareTeamBilling("team-b");

    expect(result.state).toBe("active");
    expect(result.subscriptionId).toBe("sub-b");
    expect(state.billing[1]?.square_subscription_id).toBe("sub-b");
    expect(state.billing[0]?.square_subscription_id).toBe("sub-a");
  });

  it("does not let the requested team override a subscription with no matching team evidence", async () => {
    state.billing = [pendingTeam("team-b")];
    mocks.searchSubscriptions.mockResolvedValueOnce([{ ...activeSub(), id: "sub-unknown", customer_id: "cust-new" }]);

    const result = await restoreSquareTeamBilling("team-b");

    expect(result.state).not.toBe("active");
    expect(state.billing[0]?.square_subscription_id).toBeNull();
    expect(state.upserts).toBe(0);
  });
});

describe("Second-team Continue checkout flow", () => {
  const start = startTeamCheckout as unknown as (input: {
    data: { teamId: string; modules: typeof ALL; origin: string };
    context: { userId: string; supabase: { rpc: () => Promise<{ data: boolean; error: null }> } };
  }) => Promise<CheckoutResult>;
  const input = {
    data: { teamId: "team-b", modules: [...ALL], origin: "https://coachside.live" },
    context: { userId: "owner-1", supabase: { rpc: async () => ({ data: true, error: null }) } },
  };

  it("opens Team B checkout, then reopens the same link after backing out while Team A stays paid", async () => {
    state.billing = [{ ...pendingTeam("team-a"), status: "active", modules: [...ALL], billing_provider: "square", square_subscription_id: "sub-1" }];
    const firstTeam = structuredClone(state.billing[0]);
    const first = await start(input);
    const second = await start(input);
    expect(first).toEqual({ ok: true, url: "https://square.link/u/team-b" });
    expect(second).toEqual(first);
    expect(mocks.createSubscriptionCheckout).toHaveBeenCalledTimes(1);
    expect(state.billing[0]).toEqual(firstTeam);
    expect(state.billing[1]?.square_subscription_id).toBeUndefined();
  });

  it("returns to the restored Team B membership instead of creating another checkout once its subscription exists", async () => {
    state.billing = [
      { ...pendingTeam("team-a"), status: "active", modules: [...ALL], square_subscription_id: "sub-1" },
      pendingTeam("team-b"),
    ];
    mocks.searchSubscriptions.mockResolvedValueOnce([activeSub(), { ...activeSub(), id: "sub-2", invoice_ids: ["inv-b"] }]);
    mocks.getInvoice.mockResolvedValueOnce({ id: "inv-b", status: "PAID", order_id: "order-team-b" });
    const result = await start(input);
    expect(result).toEqual({ ok: true, url: "https://coachside.live/membership?checkout=complete&team=team-b" });
    expect(mocks.createSubscriptionCheckout).not.toHaveBeenCalled();
    expect(state.billing[1]?.square_subscription_id).toBe("sub-2");
    expect(state.billing[0]?.square_subscription_id).toBe("sub-1");
  });

  it("does not create checkout when unlinked subscriptions remain ambiguous", async () => {
    state.billing = [pendingTeam("team-b")];
    mocks.searchSubscriptions.mockResolvedValueOnce([activeSub(), { ...activeSub(), id: "sub-2" }]);
    const result = await start(input);
    expect(result.ok).toBe(false);
    expect(mocks.createSubscriptionCheckout).not.toHaveBeenCalled();
    expect(state.upserts).toBe(0);
  });

  it("reuses a verified unpaid Team B link when its exact order is open despite a subscription-search failure", async () => {
    state.billing = [
      { ...pendingTeam("team-a"), status: "active", modules: [...ALL], billing_provider: "square", square_subscription_id: "sub-a" },
      { ...pendingTeam("team-b"), square_checkout_url: "https://square.link/u/team-b", square_checkout_started_at: new Date().toISOString() },
    ];
    mocks.getOrder.mockResolvedValueOnce({ id: "order-team-b", state: "OPEN", tenders: [] });
    mocks.searchSubscriptions.mockRejectedValueOnce(new Error("subscription search unavailable"));

    const result = await start(input);

    expect(result).toEqual({ ok: true, url: "https://square.link/u/team-b" });
    expect(mocks.createSubscriptionCheckout).not.toHaveBeenCalled();
    expect(state.billing[0]?.square_subscription_id).toBe("sub-a");
  });

  it("keeps checkout blocked when neither the exact order nor subscriptions can be verified", async () => {
    state.billing = [{ ...pendingTeam("team-b"), square_checkout_url: "https://square.link/u/team-b" }];
    mocks.getOrder.mockRejectedValueOnce(new Error("order unavailable"));
    mocks.searchSubscriptions.mockRejectedValueOnce(new Error("subscription search unavailable"));

    const result = await start(input);

    expect(result.ok).toBe(false);
    expect(mocks.createSubscriptionCheckout).not.toHaveBeenCalled();
    expect(state.billing[0]?.square_subscription_id).toBeNull();
  });

  it("lets a canceled Square team start a fresh checkout without restoring its old subscription", async () => {
    state.billing = [{
      ...pendingTeam("team-b"),
      status: "canceled",
      billing_provider: "square",
      square_subscription_id: "sub-old",
      square_checkout_link_id: null,
      square_checkout_order_id: null,
      square_checkout_url: null,
    }];

    const result = await start(input);

    expect(result).toEqual({ ok: true, url: "https://square.link/u/team-b" });
    expect(mocks.getSubscription).not.toHaveBeenCalled();
    expect(mocks.createSubscriptionCheckout).toHaveBeenCalledTimes(1);
    expect(state.billing[0]?.square_subscription_id).toBe("sub-old");
  });

  it("allows only one concurrent checkout start for Team B", async () => {
    state.billing = [{ ...pendingTeam("team-a"), status: "active", modules: [...ALL], billing_provider: "square", square_subscription_id: "sub-1" }];
    let release!: (value: { id: string; url: string; orderId: string }) => void;
    mocks.createSubscriptionCheckout.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));

    const first = start(input);
    await vi.waitFor(() => expect(mocks.createSubscriptionCheckout).toHaveBeenCalledTimes(1));
    const second = await start(input);
    release({ id: "link-b", url: "https://square.link/u/team-b", orderId: "order-b" });

    expect((await first).ok).toBe(true);
    expect(second.ok).toBe(false);
    expect(mocks.createSubscriptionCheckout).toHaveBeenCalledTimes(1);
    expect(state.attempts.filter((attempt) => attempt.team_id === "team-b")).toHaveLength(1);
  });

  it("retains an expired unpaid attempt when Team B changes plans", async () => {
    state.billing = [{
      ...pendingTeam("team-b"),
      square_checkout_url: "https://square.link/u/old",
      square_checkout_started_at: new Date(1_000).toISOString(),
    }];
    state.attempts = [{
      id: "33333333-3333-4333-8333-333333333333",
      team_id: "team-b",
      status: "open",
      square_customer_id: "cust-1",
      square_checkout_link_id: "link-team-b",
      square_checkout_order_id: "order-team-b",
      square_checkout_url: "https://square.link/u/old",
      square_subscription_id: null,
    }];
    mocks.getOrder.mockResolvedValueOnce({ id: "order-team-b", state: "OPEN", tenders: [] });
    mocks.createSubscriptionCheckout.mockResolvedValueOnce({ id: "link-new", url: "https://square.link/u/new", orderId: "order-new" });

    const result = await start({ ...input, data: { ...input.data, modules: ["playbook_plus"] } });

    expect(result).toEqual({ ok: true, url: "https://square.link/u/new" });
    expect(state.attempts[0]?.status).toBe("abandoned");
    expect(state.attempts[0]?.square_checkout_order_id).toBe("order-team-b");
    expect(state.attempts[1]?.status).toBe("open");
    expect(state.attempts[1]?.plan_variation_id).toBe("VAR_SINGLE");
  });

  it("keeps a failed Square checkout request reviewable and does not create another on retry", async () => {
    state.billing = [];
    mocks.createSubscriptionCheckout.mockRejectedValueOnce(new Error("Square response lost"));

    const first = await start(input);
    const second = await start(input);

    expect(first.ok).toBe(false);
    expect(second.ok).toBe(false);
    expect(mocks.createSubscriptionCheckout).toHaveBeenCalledTimes(1);
    expect(state.attempts[0]?.status).toBe("review");
  });
});

describe("Durable attempt provenance", () => {
  it("resolves a late old-order webhook to Team B and ACKs its duplicate without a second grant", async () => {
    state.billing = [{ ...pendingTeam("team-b"), pending_modules: ["gameday_plus"], square_checkout_order_id: "order-new" }];
    state.attempts = [{
      id: "33333333-3333-4333-8333-333333333333",
      team_id: "team-b",
      billing_owner: "owner-team-b",
      modules: ["playbook_plus"],
      plan_variation_id: "VAR_SINGLE",
      status: "abandoned",
      square_customer_id: "cust-1",
      square_checkout_order_id: "order-old",
      square_subscription_id: null,
    }];
    state.event = { event_id: "square:event-late", event_type: "invoice.payment_made", processed: false, attempt_count: 0 };
    mocks.getInvoice.mockResolvedValue({ id: "inv-old", status: "PAID", order_id: "order-old", subscription_id: "sub-old" });
    mocks.getSubscription.mockResolvedValue({ sub: { ...activeSub(), id: "sub-old", plan_variation_id: "VAR_SINGLE", invoice_ids: ["inv-old"] }, actions: [] });
    const raw = JSON.stringify({ event_id: "event-late", type: "invoice.payment_made", data: { object: { invoice: { id: "inv-old" } } } });

    const first = await processSquareWebhook(raw);
    const duplicate = await processSquareWebhook(raw);

    expect(first.status).toBe(200);
    expect(await duplicate.text()).toContain("already processed");
    expect(state.billing[0]?.square_subscription_id).toBe("sub-old");
    expect(state.billing[0]?.modules).toEqual(["playbook_plus"]);
    expect(state.attempts[0]?.status).toBe("completed");
    expect(state.attempts[0]?.square_checkout_order_id).toBe("order-old");
    expect(state.upserts).toBe(1);
  });

  it("does not attach a subscription whose invoice order belongs to Team A", async () => {
    state.billing = [
      { ...pendingTeam("team-a"), status: "active", modules: [...ALL], billing_provider: "square", square_subscription_id: "sub-a" },
      pendingTeam("team-b"),
    ];
    mocks.searchSubscriptions.mockResolvedValueOnce([{ ...activeSub(), id: "sub-unknown", invoice_ids: ["inv-a"] }]);
    mocks.getInvoice.mockResolvedValue({ id: "inv-a", status: "PAID", order_id: "order-team-a" });

    const result = await restoreSquareTeamBilling("team-b");

    expect(result.state).not.toBe("active");
    expect(state.billing[1]?.square_subscription_id).toBeNull();
    expect(state.upserts).toBe(0);
  });

  it("rejects a browser attempt ID that belongs to another team", async () => {
    state.attempts = [{
      id: "33333333-3333-4333-8333-333333333333",
      team_id: "team-b",
      status: "open",
      square_customer_id: "cust-1",
      square_checkout_order_id: "order-team-b",
      square_subscription_id: null,
    }];

    const result = await restoreSquareTeamBilling("team-a", "33333333-3333-4333-8333-333333333333");

    expect(result.state).toBe("error");
    expect(result.reason).toContain("does not belong");
    expect(mocks.getSubscription).not.toHaveBeenCalled();
    expect(state.upserts).toBe(0);
  });
});

describe("checkoutAttemptNeverIssued", async () => {
  const { checkoutAttemptNeverIssued } = await import("./squareWebhook.server");
  const base = { square_checkout_order_id: null, square_checkout_link_id: null, square_checkout_url: null, created_at: null };
  const now = Date.parse("2026-12-14T12:00:00Z");
  it("retires a failed link creation", () => {
    expect(checkoutAttemptNeverIssued({ ...base, status: "review", updated_at: "2026-12-14T11:59:59Z" }, now)).toBe(true);
  });
  it("retires only stale creating attempts", () => {
    expect(checkoutAttemptNeverIssued({ ...base, status: "creating", updated_at: "2026-12-14T11:59:30Z" }, now)).toBe(false);
    expect(checkoutAttemptNeverIssued({ ...base, status: "creating", updated_at: "2026-12-14T11:50:00Z" }, now)).toBe(true);
  });
  it("never retires an attempt whose link was issued", () => {
    expect(checkoutAttemptNeverIssued({ ...base, status: "review", square_checkout_link_id: "L1", updated_at: null }, now)).toBe(false);
    expect(checkoutAttemptNeverIssued({ ...base, status: "open", square_checkout_url: "u", updated_at: null }, now)).toBe(false);
  });
});

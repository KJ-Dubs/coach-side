import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  getInvoice: vi.fn(),
  getCustomerEmail: vi.fn(),
  searchSubscriptions: vi.fn(),
}));

vi.mock("./billing.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./billing.server")>();
  return {
    ...actual,
    getSubscription: mocks.getSubscription,
    getInvoice: mocks.getInvoice,
    getCustomerEmail: mocks.getCustomerEmail,
    searchSubscriptions: mocks.searchSubscriptions,
    squareEnvironment: () => "production",
    variationMap: () => ({ single: "VAR_SINGLE", duo: "VAR_DUO", complete: "VAR_COMPLETE" }),
  };
});

const dbState = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("./notify.server", () => ({ adminDb: async () => dbState.current }));

import { processSquareWebhook, restoreSquareTeamBilling } from "./squareWebhook.server";

type Row = any;
type Result = { data: any; error: any };

const ALL = ["playbook_plus", "gameday_plus", "team_hub_plus"];
const state = {
  event: null as Row | null,
  billing: [] as Row[],
  profiles: [] as Row[],
  activities: [] as Row[],
  insertError: null as Row | null,
  upserts: 0,
};

class FakeQuery implements PromiseLike<Result> {
  private filters: { field: string; value: any }[] = [];

  constructor(private table: string) {}

  select(_columns?: string) { return this; }
  eq(field: string, value: any) { this.filters.push({ field, value }); return this; }
  in(field: string, values: any[]) { this.filters.push({ field, value: values }); return this; }
  not(_field: string, _op: string, _value: any) { return this; }
  is(_field: string, _value: any) { return this; }
  ilike(_field: string, _value: string) { return this; }

  private rows(): Row[] {
    let rows: Row[];
    if (this.table === "team_billing") rows = state.billing;
    else if (this.table === "profiles") rows = state.profiles;
    else if (this.table === "billing_webhook_events") rows = state.event ? [state.event] : [];
    else rows = [];
    return rows.filter((row) => this.filters.every(({ field, value }) =>
      Array.isArray(value) ? value.includes(row[field]) : row[field] === value,
    ));
  }

  async maybeSingle(): Promise<Result> { return { data: this.rows()[0] ?? null, error: null }; }

  then(onFulfilled?: any, onRejected?: any): PromiseLike<any> {
    return Promise.resolve({ data: this.rows(), error: null }).then(onFulfilled, onRejected);
  }

  async insert(row: Row): Promise<Result> {
    if (this.table === "billing_webhook_events") {
      if (state.insertError) return { data: null, error: state.insertError };
      if (state.event?.event_id === row.event_id) return { data: null, error: { code: "23505", message: "duplicate" } };
      state.event = { processed: false, attempt_count: 0, ...row };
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
  state.profiles = [];
  state.activities = [];
  state.insertError = null;
  state.upserts = 0;
  dbState.current = { from: (table: string) => new FakeQuery(table) };
  mocks.getSubscription.mockReset().mockResolvedValue({ sub: activeSub(), actions: [] });
  mocks.getInvoice.mockReset();
  mocks.getCustomerEmail.mockReset().mockResolvedValue(null);
  mocks.searchSubscriptions.mockReset().mockResolvedValue([activeSub()]);
});

afterEach(() => {
  process.env = { ...savedEnv };
});

describe("Square webhook durable retry and idempotency", () => {
  it("retries an unprocessed duplicate, activates Complete once, then ACKs later duplicates", async () => {
    state.event = { event_id: "square:event-1", event_type: "subscription.created", processed: false, attempt_count: 0 };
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
      .mockResolvedValueOnce({ id: "inv-1", status: "PAID", order_id: "order-a" })
      .mockResolvedValueOnce({ id: "inv-1", status: "PAID", order_id: "order-a", subscription_id: "sub-1" });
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
  it("stays pending when Square has no subscription and does not create a replacement", async () => {
    mocks.searchSubscriptions.mockResolvedValueOnce([]);
    const result = await restoreSquareTeamBilling("team-a");
    expect(result.state).toBe("pending");
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("No new checkout was created");
    expect(state.upserts).toBe(0);
  });

  it("verifies and restores the existing paid Complete subscription without creating checkout", async () => {
    const result = await restoreSquareTeamBilling("team-a");
    expect(result.state).toBe("active");
    expect(result.modules).toEqual(ALL);
    expect(mocks.searchSubscriptions).toHaveBeenCalledWith({ customerId: "cust-1" });
    expect(state.billing[0]?.square_subscription_id).toBe("sub-1");
    expect(state.upserts).toBe(1);
  });
});

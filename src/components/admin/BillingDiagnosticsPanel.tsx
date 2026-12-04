import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BubbleButton, EmptyState, Label, Note, Panel, Pill } from "@/components/Bubbles";
import { getSquareBillingDiagnostics, reconcileSquareBilling } from "@/lib/billing.functions";

function YesNo({ label, on }: { label: string; on: boolean }) {
  return (
    <Pill tone={on ? "success" : "danger"}>
      {label}: {on ? "yes" : "no"}
    </Pill>
  );
}

/** Owner-only recovery and processor status. Never displays secret values. */
export function BillingDiagnosticsPanel() {
  const fn = useServerFn(getSquareBillingDiagnostics);
  const reconcile = useServerFn(reconcileSquareBilling);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["square-billing-diagnostics"], queryFn: () => fn() });
  const d = q.data;

  const run = async (input: { teamId?: string; eventId?: string }) => {
    try {
      const r = await reconcile({ data: input });
      const ok = r.results.filter((x) => x.ok).length;
      toast.success(`${ok} of ${r.results.length} reconciliation(s) verified`);
      const failed = r.results.find((x) => !x.ok && x.reason);
      if (failed) toast.message(failed.reason!);
      await qc.invalidateQueries({ queryKey: ["square-billing-diagnostics"] });
      await qc.invalidateQueries({ queryKey: ["team-billing"] });
      await qc.invalidateQueries({ queryKey: ["team-entitlement"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reconciliation failed");
    }
  };

  return (
    <Panel className="mb-3 flex flex-col gap-2">
      <Label>Billing diagnostics · owner only</Label>
      {!d ? (
        <EmptyState>{q.isError ? "Could not load billing diagnostics" : "Loading…"}</EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Pill tone="grape">Provider: {d.provider}</Pill>
            <Pill tone={d.environment === "production" ? "flame" : "muted"}>
              Environment: {d.environment}
              {d.environmentExplicit ? "" : " (default)"}
            </Pill>
            <Pill tone={d.configured ? "success" : "danger"}>{d.configured ? "Checkout ready" : "Setup incomplete"}</Pill>
            <Pill tone="muted">Enforcement {d.enforcementEnabled ? "on" : "off"}</Pill>
          </div>
          <div className="flex flex-wrap gap-2">
            <YesNo label="Access token" on={d.accessToken} />
            <YesNo label="Location" on={d.location} />
            <YesNo label="Webhook signature key" on={d.webhookSignature} />
            <YesNo label="$6 plan (one module)" on={d.variations.single} />
            <YesNo label="$12 plan (two modules)" on={d.variations.duo} />
            <YesNo label="$15 plan (Complete)" on={d.variations.complete} />
            <Pill tone="muted">App ID (optional): {d.appId ? "yes" : "no"}</Pill>
          </div>
          <div className="flex flex-wrap gap-2">
            <Pill tone="neutral" className="break-all">Webhook URL: {d.webhookUrl}</Pill>
          </div>
          <Note>
            In Square, subscribe this exact URL to subscription.created, subscription.updated, invoice.payment_made and
            invoice.scheduled_charge_failed. Unmatched events stay queued; no payment or customer notification is sent here.
          </Note>
          <div className="flex flex-wrap gap-2">
            {d.squareTeams.length === 0 ? (
              <Pill tone="muted">No Square memberships yet</Pill>
            ) : (
              d.squareTeams.map((s) => (
                <Pill key={s.status} tone="grape">
                  {s.status}: {s.count}
                </Pill>
              ))
            )}
            <Pill tone={d.openCheckouts ? "flame" : "muted"}>Pending checkouts: {d.openCheckouts}</Pill>
            <Pill tone={d.failedReconciliations ? "danger" : "success"}>Unprocessed events: {d.failedReconciliations}</Pill>
            <Pill tone="muted">Legacy Stripe live: {d.legacyStripeLive}</Pill>
            <Pill tone="muted">
              Last webhook: {d.lastWebhookAt ? new Date(d.lastWebhookAt).toLocaleString() : "none yet"}
            </Pill>
          </div>

          <BubbleButton size="sm" tone="grape" className="w-fit" onClick={() => void run({})}>
            Reconcile pending checkouts & retryable events
          </BubbleButton>

          {d.pendingCheckouts.length ? (
            <div className="flex flex-col gap-2">
              <Label>Pending checkouts</Label>
              {d.pendingCheckouts.map((c) => (
                <div key={c.teamId} className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-surface-2/60 px-3 py-2">
                  <Pill tone="flame">{c.teamName}</Pill>
                  <Pill tone="muted">{c.startedAt ? new Date(c.startedAt).toLocaleString() : "Unknown start"}</Pill>
                  <BubbleButton size="sm" tone="neutral" onClick={() => void run({ teamId: c.teamId })}>Restore Membership</BubbleButton>
                  {c.lastError ? <Note tone="flame" className="w-full">{c.lastError}</Note> : null}
                </div>
              ))}
            </div>
          ) : null}

          {d.recentEvents.length ? (
            <div className="flex flex-col gap-2">
              <Label>Recent webhook events</Label>
              {d.recentEvents.map((e) => (
                <div key={e.eventId} className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-surface-2/60 px-3 py-2">
                  <Pill tone={e.processed ? "success" : "danger"}>{e.type}</Pill>
                  <Pill tone="muted">{new Date(e.receivedAt).toLocaleString()}</Pill>
                  <Pill tone="muted">Attempts: {e.attempts}</Pill>
                  {!e.processed && e.subscriptionId ? (
                    <BubbleButton size="sm" tone="neutral" onClick={() => void run({ eventId: e.eventId })}>Retry verified event</BubbleButton>
                  ) : null}
                  {!e.processed && !e.subscriptionId ? <Pill tone="flame">Needs checkout recovery</Pill> : null}
                  {e.error ? <Note tone="flame" className="w-full">{e.error}</Note> : null}
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}
    </Panel>
  );
}

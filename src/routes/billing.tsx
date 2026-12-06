import { createFileRoute, Link } from "@tanstack/react-router";
import { Pill } from "@/components/Bubbles";
import { PublicPageShell, marketingCtaCls } from "@/components/marketing/PublicPageShell";
import { COMPLETE_NAME, COMPLETE_PRICE, MODULES } from "@/lib/entitlements";
import { SUPPORT_EMAIL } from "@/lib/marketingData";

export const Route = createFileRoute("/billing")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Billing & Cancellation — CoachSide" },
      {
        name: "description",
        content:
          "How CoachSide team memberships are billed through Square, how cancellation works at period end, and what happens to your team's data.",
      },
      { property: "og:title", content: "Billing & Cancellation — CoachSide" },
      {
        property: "og:description",
        content:
          "One monthly charge per team, processed by Square. Cancel from Membership anytime and keep access through the paid period.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://coachside.live/billing" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://coachside.live/billing" }],
  }),
  component: BillingPolicyPage,
});

function BillingPolicyPage() {
  return (
    <PublicPageShell>
      <section className="rounded-[2rem] border-2 border-flame/50 bg-flame/10 p-5 sm:p-8">
        <div className="flex flex-col gap-3">
          <Pill tone="flame" className="self-start">
            Billing &amp; cancellation
          </Pill>
          <h1 className="text-3xl font-black leading-tight text-foreground sm:text-5xl">
            Simple team billing. Cancel from Membership anytime.
          </h1>
          <p className="max-w-2xl text-base font-semibold leading-relaxed text-muted-foreground">
            CoachSide is free to start with no credit card required. Paid plans are billed monthly per team and
            processed by Square.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-6 rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-8">
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-black text-foreground">1. How pricing works</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Memberships belong to a team, not an individual seat. Free Core is $0 forever. Paid modules (
            {MODULES.playbook_plus.name}, {MODULES.team_hub_plus.name}, and {MODULES.gameday_plus.name}) are $
            {MODULES.playbook_plus.price}/month each, two modules are $12/month, and all three together become{" "}
            {COMPLETE_NAME} at ${COMPLETE_PRICE}/month per team (including CoachSide AI Assistant).
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-5">
          <h2 className="text-xl font-black text-foreground">2. Payment processing</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            New paid team memberships are processed through Square. Teams with an existing legacy Stripe subscription
            continue to be managed on Stripe until canceled.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-5">
          <h2 className="text-xl font-black text-foreground">3. How cancellation works</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Any coach on the team can cancel a paid membership from the Membership screen by selecting{" "}
            <strong className="text-foreground">Cancel at period end</strong>. Your team keeps full access to paid
            features through the end of the current paid period, and you can undo a scheduled cancellation before that
            date if you change your mind.
          </p>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Canceling never deletes your team, roster, plays, drills or game history. When the paid period ends, the
            team returns to Free Core.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-5">
          <h2 className="text-xl font-black text-foreground">4. Billing questions</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            For receipt, card or billing questions, email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-bold text-foreground underline underline-offset-2">
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link to="/privacy" className={marketingCtaCls("neutral", "md")}>
          Privacy
        </Link>
        <Link to="/auth" search={{ mode: "signup" }} className={marketingCtaCls("flame", "md")}>
          Start Free
        </Link>
      </div>
    </PublicPageShell>
  );
}
import { createFileRoute, Link } from "@tanstack/react-router";
import { Pill } from "@/components/Bubbles";
import { PublicPageShell, marketingCtaCls } from "@/components/marketing/PublicPageShell";
import { COMPLETE_NAME, COMPLETE_PRICE, MODULES } from "@/lib/entitlements";
import { buildFaqJsonLd, type FaqItem } from "@/lib/marketingData";

const FAQS: FaqItem[] = [
  {
    question: "How does CoachSide pricing compare to Elite Hoops for one team?",
    answer: `Elite Hoops offers Pro ($12.99/month, $24.99/quarter, or $59.99/year) and a Team Plan starting at $200/year for one shared team (which includes Pro and unlimited invited coaches, players and parents). CoachSide starts free, offers individual $6/month modules per team, and ${COMPLETE_NAME} is $${COMPLETE_PRICE}/month per team ($180/year if kept all 12 months, or less if you only pay during your season).`,
  },
  {
    question: "Does Elite Hoops require paying for Pro on top of the Team Plan?",
    answer:
      "No. Elite Hoops' public Team Plan starts at $200/year for one shared team and already includes Pro features, with invited coaches, players and parents joining free.",
  },
  {
    question: "When does CoachSide make more sense than Elite Hoops?",
    answer:
      "CoachSide is built for coaches who want one place for animated plays plus a team Locker Room (roster, chat, plans, schedule) and tap-the-court GameDay live stats and shot charts, or coaches who prefer flexible monthly per-team billing instead of an annual commitment.",
  },
  {
    question: "Can I try CoachSide without a credit card?",
    answer:
      "Yes. CoachSide Free Core includes Play Maker basics, Coach's Board, Drill Maker, Practice Planner, score-only GameDay, roster and basic Locker Room with no credit card required.",
  },
];

const ROWS: { area: string; coachside: string; competitor: string }[] = [
  {
    area: "Free tier",
    coachside: "Free Core ($0 forever): Play Maker basics, Coach's Board, score-only GameDay, drills, practice planner, roster, basic Locker Room",
    competitor: "Free access to basic app features; Pro or Team Plan required for full sharing and Pro tools",
  },
  {
    area: "Individual / single-module pricing",
    coachside: `$${MODULES.playbook_plus.price}/month per team for any single module (${MODULES.playbook_plus.name}, ${MODULES.team_hub_plus.name}, or ${MODULES.gameday_plus.name}); $12/month for two`,
    competitor: "Pro: $12.99/month, $24.99/quarter, or $59.99/year",
  },
  {
    area: "Full shared team pricing",
    coachside: `${COMPLETE_NAME}: $${COMPLETE_PRICE}/month per team ($180/year if held 12 months), billed monthly — cancel at period end anytime`,
    competitor: "Team Plan: starts at $200/year for one shared team (includes Pro; unlimited invited coaches, players and parents)",
  },
  {
    area: "Team operations & Locker Room",
    coachside: "Built-in Locker Room with QR player onboarding, team chat, announcements, plans, schedule and Google Calendar sync",
    competitor: "Focused primarily on playbooks, animations and shared team play access",
  },
  {
    area: "Game-day live stats & shot charts",
    coachside: "Free scoreboard mode; GameDay+ adds tap-the-court player stats, shot charts, lineups and shareable game reports",
    competitor: "Playbook-first app rather than a court-location live stat tracker",
  },
];

export const Route = createFileRoute("/compare/elite-hoops")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "CoachSide vs Elite Hoops — Basketball Coaching App Comparison" },
      {
        name: "description",
        content:
          "Compare CoachSide and Elite Hoops pricing, team sharing, Locker Room tools and live GameDay stats. Information checked December 2026.",
      },
      { property: "og:title", content: "CoachSide vs Elite Hoops — Coaching Platform Comparison" },
      {
        property: "og:description",
        content:
          "Transparent pricing and feature comparison between CoachSide ($0 free, $6 modules, $15/mo Complete per team) and Elite Hoops.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://coachside.live/compare/elite-hoops" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://coachside.live/compare/elite-hoops" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(buildFaqJsonLd(FAQS)),
      },
    ],
  }),
  component: CompareEliteHoopsPage,
});

function CompareEliteHoopsPage() {
  return (
    <PublicPageShell>
      <section className="rounded-[2rem] border-2 border-grape/50 bg-grape/10 p-5 sm:p-8">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="grape">Comparison</Pill>
            <Pill tone="muted">Information checked December 2026</Pill>
          </div>
          <h1 className="text-3xl font-black leading-tight text-foreground sm:text-5xl">
            CoachSide vs Elite Hoops
          </h1>
          <p className="max-w-2xl text-base font-semibold leading-relaxed text-muted-foreground">
            Both apps help basketball coaches draw and share plays. Here is an honest look at how pricing, team
            operations and game-day tracking compare so you can pick the right fit for your team.
          </p>
        </div>
      </section>

      <section className="overflow-hidden rounded-[2rem] border-2 border-border/70 bg-surface/85 shadow-xl shadow-background/40">
        <div className="border-b border-border/60 bg-surface-2/80 px-5 py-3">
          <h2 className="text-lg font-black uppercase tracking-wider text-foreground">Side-by-side comparison</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left">
            <thead>
              <tr className="border-b border-border/60 bg-surface-2/40 text-xs font-black uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="px-4 py-3">Area</th>
                <th scope="col" className="px-4 py-3 text-foreground">CoachSide</th>
                <th scope="col" className="px-4 py-3">Elite Hoops</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.area} className="border-t border-border/60 align-top">
                  <th scope="row" className="px-4 py-3.5 text-sm font-black text-foreground">{r.area}</th>
                  <td className="px-4 py-3.5 text-sm font-semibold leading-relaxed text-foreground">{r.coachside}</td>
                  <td className="px-4 py-3.5 text-sm font-semibold leading-relaxed text-muted-foreground">{r.competitor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-[2rem] border-2 border-flame/50 bg-surface/85 p-5 sm:p-6">
          <Pill tone="flame" className="self-start">Best for CoachSide</Pill>
          <h2 className="text-2xl font-black text-foreground">One coach running the whole team</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Choose CoachSide if you want animated plays, a player Locker Room (roster, chat, plans, schedule) and
            courtside GameDay stat tracking in one app — or if you want flexible $6/month modules or $15/month
            Complete billed month to month for your season.
          </p>
        </div>

        <div className="flex flex-col gap-3 rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-6">
          <Pill tone="muted" className="self-start">Best for Elite Hoops</Pill>
          <h2 className="text-2xl font-black text-foreground">Dedicated playbook-only annual teams</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Elite Hoops is a well-established basketball playbook app if your main need is drawing and sharing plays
            on an annual plan ($59.99/year for Pro, or starting at $200/year for a shared Team Plan that includes Pro
            and unlimited invited coaches, players and parents).
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-8">
        <h2 className="text-2xl font-black text-foreground">Transparent pricing &amp; why CoachSide is different</h2>
        <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
          With CoachSide, you only pay for the modules your team uses: $6/month for {MODULES.playbook_plus.name},
          $6/month for {MODULES.team_hub_plus.name}, or $6/month for {MODULES.gameday_plus.name}. All three together
          cap at ${COMPLETE_PRICE}/month per team for {COMPLETE_NAME} (including CoachSide AI Assistant) — $180/year
          if kept all 12 months, and less if you cancel from Membership in the offseason.
        </p>
        <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
          The biggest difference is scope: CoachSide connects your Play Maker directly to your team Locker Room and
          live GameDay stat tracker so you don’t have to bolt on a separate team messaging app and a separate
          scorebook or stat spreadsheet.
        </p>
        <p className="text-xs font-semibold text-muted-foreground">
          Information checked December 2026. Official competitor details:{" "}
          <a
            href="https://www.elitehoopsapp.com/"
            target="_blank"
            rel="noreferrer"
            className="font-bold text-foreground underline underline-offset-2 hover:text-flame"
          >
            elitehoopsapp.com
          </a>
          .
        </p>
      </section>

      <section className="flex flex-col gap-4 rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-8">
        <h2 className="text-2xl font-black text-foreground">Frequently asked questions</h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          {FAQS.map((item) => (
            <div key={item.question} className="flex flex-col gap-1.5 rounded-2xl border border-border/70 bg-surface-2/60 p-4">
              <dt className="text-sm font-black text-foreground">{item.question}</dt>
              <dd className="text-sm font-semibold leading-relaxed text-muted-foreground">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-col items-center gap-4 rounded-[2rem] border-2 border-flame/60 bg-flame/10 p-6 text-center sm:p-8">
        <h2 className="text-2xl font-black text-foreground">Try CoachSide free with your team.</h2>
        <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-center">
          <Link to="/auth" search={{ mode: "signup" }} className={marketingCtaCls("flame", "lg")}>
            Start Free
          </Link>
          <Link to="/library" className={marketingCtaCls("neutral", "lg")}>
            Explore Plays
          </Link>
        </div>
      </section>
    </PublicPageShell>
  );
}
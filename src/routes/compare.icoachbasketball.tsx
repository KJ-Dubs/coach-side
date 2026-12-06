import { createFileRoute, Link } from "@tanstack/react-router";
import { Pill } from "@/components/Bubbles";
import { PublicPageShell, marketingCtaCls } from "@/components/marketing/PublicPageShell";
import { COMPLETE_NAME, COMPLETE_PRICE, MODULES } from "@/lib/entitlements";
import { buildFaqJsonLd, type FaqItem } from "@/lib/marketingData";

const FAQS: FaqItem[] = [
  {
    question: "How does CoachSide compare to iCoachBasketball on pricing?",
    answer: `iCoachBasketball offers a Free tier, an Individual Coach plan at €5.83/month billed yearly, and a Club Structure plan at €55.73/month billed yearly (admin + 10 coaches). CoachSide offers Free Core ($0), flexible $6/month per-team modules, and ${COMPLETE_NAME} at $${COMPLETE_PRICE}/month per team with monthly billing and no annual lock-in.`,
  },
  {
    question: "What does CoachSide include that iCoachBasketball focuses less on?",
    answer:
      "CoachSide pairs its Play Maker and practice tools with a player-facing Locker Room (QR onboarding, team chat, shared play folders, parent/family sharing) and a courtside tap-the-court GameDay live stat tracker with shot charts and shareable game reports.",
  },
  {
    question: "What is iCoachBasketball strongest at?",
    answer:
      "iCoachBasketball's public feature set centers on practice planning, playbooks and drills, play and drill creation, attendance, automated practice building and team reports, with a dedicated Club Structure tier for multi-coach clubs.",
  },
  {
    question: "Can I use CoachSide for just one season without paying all year?",
    answer:
      "Yes. CoachSide paid plans are billed monthly per team through Square, and you can cancel at period end from Membership whenever your season wraps up.",
  },
];

const ROWS: { area: string; coachside: string; competitor: string }[] = [
  {
    area: "Free tier",
    coachside: "Free Core ($0 forever): Play Maker basics, Coach's Board, score-only GameDay, Drill Maker, Practice Planner, roster, basic Locker Room",
    competitor: "Free tier available",
  },
  {
    area: "Individual / single-team pricing",
    coachside: `$${MODULES.playbook_plus.price}/month per module per team, or $${COMPLETE_PRICE}/month per team for ${COMPLETE_NAME} (billed monthly)`,
    competitor: "Individual Coach: €5.83/month billed yearly",
  },
  {
    area: "Club / multi-coach pricing",
    coachside: "Priced per team ($6/module or $15/month Complete) — built for individual coaches rather than club-wide admin",
    competitor: "Club Structure: €55.73/month billed yearly for admin + 10 coaches",
  },
  {
    area: "Player Locker Room & family sharing",
    coachside: "Player QR/link onboarding, team chat, plans, shared play folders, public game report links and parent/family sharing",
    competitor: "Focused on coach-side practice planning, playbooks, drills, attendance and team reports",
  },
  {
    area: "Game-day live stat tracking",
    coachside: "Courtside tap-the-court live stat tracking (shots with locations, rebounds, assists, steals, turnovers, fouls, substitutions, shot charts)",
    competitor: "Public feature set centers on practice planning, automated practices, playbooks/drills, attendance and team reports",
  },
];

export const Route = createFileRoute("/compare/icoachbasketball")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "CoachSide vs iCoachBasketball — Basketball Coaching App Comparison" },
      {
        name: "description",
        content:
          "Compare CoachSide and iCoachBasketball pricing, Locker Room player sharing and courtside GameDay live stats. Information checked December 2026.",
      },
      { property: "og:title", content: "CoachSide vs iCoachBasketball — Coaching Platform Comparison" },
      {
        property: "og:description",
        content:
          "Transparent pricing and feature comparison between CoachSide and iCoachBasketball for basketball coaches.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://coachside.live/compare/icoachbasketball" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://coachside.live/compare/icoachbasketball" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(buildFaqJsonLd(FAQS)),
      },
    ],
  }),
  component: CompareICoachPage,
});

function CompareICoachPage() {
  return (
    <PublicPageShell>
      <section className="rounded-[2rem] border-2 border-grape/50 bg-grape/10 p-5 sm:p-8">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="grape">Comparison</Pill>
            <Pill tone="muted">Information checked December 2026</Pill>
          </div>
          <h1 className="text-3xl font-black leading-tight text-foreground sm:text-5xl">
            CoachSide vs iCoachBasketball
          </h1>
          <p className="max-w-2xl text-base font-semibold leading-relaxed text-muted-foreground">
            Both platforms support basketball playbooks, drills and practice planning. Here is how they differ on
            player Locker Room onboarding, family sharing, live game-day stat tracking and billing.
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
                <th scope="col" className="px-4 py-3">iCoachBasketball</th>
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
          <h2 className="text-2xl font-black text-foreground">Player Locker Room + live GameDay stats</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Choose CoachSide if you want players and parents plugged into a simple team Locker Room via QR code,
            plus tap-the-court live GameDay stats, shot charts and shareable game reports — billed month to month per
            team.
          </p>
        </div>

        <div className="flex flex-col gap-3 rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-6">
          <Pill tone="muted" className="self-start">Best for iCoachBasketball</Pill>
          <h2 className="text-2xl font-black text-foreground">Automated practice planning &amp; club structure</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            iCoachBasketball is a strong option if your top priority is automated practice building, drill/playbook
            organization and attendance on an annual individual plan (€5.83/month billed yearly) or a multi-coach Club
            Structure plan (€55.73/month billed yearly for admin + 10 coaches).
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-8">
        <h2 className="text-2xl font-black text-foreground">Transparent pricing &amp; why CoachSide is different</h2>
        <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
          CoachSide is built around the full week of a single team coach: drawing plays before practice, getting
          players onto the same page in the Locker Room, sharing schedules and reports with families, and tapping
          live shots and stats right on the court during the game.
        </p>
        <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
          You can start on Free Core ($0), add a single $6/month module if you only want one upgrade, or choose{" "}
          {COMPLETE_NAME} at ${COMPLETE_PRICE}/month per team with monthly billing and cancellation at period end from
          Membership.
        </p>
        <p className="text-xs font-semibold text-muted-foreground">
          Information checked December 2026. Official competitor details:{" "}
          <a
            href="https://www.icoachbasketball.com/"
            target="_blank"
            rel="noreferrer"
            className="font-bold text-foreground underline underline-offset-2 hover:text-flame"
          >
            icoachbasketball.com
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
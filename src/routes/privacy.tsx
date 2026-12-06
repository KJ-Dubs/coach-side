import { createFileRoute, Link } from "@tanstack/react-router";
import { Pill } from "@/components/Bubbles";
import { PublicPageShell, marketingCtaCls } from "@/components/marketing/PublicPageShell";
import { SUPPORT_EMAIL } from "@/lib/marketingData";

export const Route = createFileRoute("/privacy")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Privacy — CoachSide" },
      {
        name: "description",
        content:
          "Plain-language overview of what CoachSide stores, how player roster data stays private by default, and how to contact us about deletion.",
      },
      { property: "og:title", content: "Privacy — CoachSide" },
      {
        property: "og:description",
        content: "CoachSide does not sell player roster data. See what we store and how team privacy works.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://coachside.live/privacy" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://coachside.live/privacy" }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <PublicPageShell>
      <section className="rounded-[2rem] border-2 border-grape/50 bg-grape/10 p-5 sm:p-8">
        <div className="flex flex-col gap-3">
          <Pill tone="grape" className="self-start">
            Privacy
          </Pill>
          <h1 className="text-3xl font-black leading-tight text-foreground sm:text-5xl">
            Your roster stays yours.
          </h1>
          <p className="max-w-2xl text-base font-semibold leading-relaxed text-muted-foreground">
            CoachSide does not sell player roster data. This page explains in plain language what CoachSide stores to
            run your team’s playbook, locker room and stats, and what stays private.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-6 rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-8">
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-black text-foreground">1. What CoachSide stores</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            To run the app, CoachSide stores the information you and your team enter: account sign-in details (such as
            your email address and display name), team names and rosters, plays, drills, practice plans, schedules,
            attendance records, team chat messages, and game stat events.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-5">
          <h2 className="text-xl font-black text-foreground">2. Player roster privacy by default</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Player roster information is not publicly exposed by default. Only authorized coaches and joined members of
            a team can view that team’s private roster and locker room. CoachSide does not sell player roster data.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-5">
          <h2 className="text-xl font-black text-foreground">3. Public and shared links</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Public pages and share links only expose what a coach intentionally publishes or shares — for example, a
            play or drill published to the public CoachSide Library, a coach-created share link for a play folder, or a
            coach-enabled game report link. Coaches can revoke share links at any time.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-5">
          <h2 className="text-xl font-black text-foreground">4. Services used to run CoachSide</h2>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm font-semibold leading-relaxed text-muted-foreground">
            <li>
              <strong className="text-foreground">Sign-in &amp; app storage:</strong> Signing in stores session tokens
              in your browser so you stay signed in across gym and mobile sessions.
            </li>
            <li>
              <strong className="text-foreground">Payments:</strong> Paid team memberships are processed by Square
              (existing legacy subscriptions remain on Stripe until canceled). CoachSide does not store full payment
              card numbers.
            </li>
            <li>
              <strong className="text-foreground">Optional integrations:</strong> Google Calendar sync only runs when a
              coach explicitly connects a calendar. The CoachSide AI Assistant only sends prompts when a coach with
              CoachSide Complete uses it.
            </li>
          </ul>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-5">
          <h2 className="text-xl font-black text-foreground">5. Visitor statistics &amp; hosting cookie</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            CoachSide uses Lovable’s visitor analytics, which uses no cookies, stores nothing on your device, does not
            keep IP addresses and does not identify visitors. Lovable collects this data for us.{" "}
            <a
              href="https://lovable.dev/privacy"
              target="_blank"
              rel="noreferrer"
              className="font-bold text-foreground underline underline-offset-2 hover:text-flame"
            >
              Lovable’s privacy policy
            </a>{" "}
            explains how it handles it.
          </p>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            It records the pages visited, where visitors came from, country, browser, operating system and device type,
            how long visitors stay, how fast pages load, errors and clicks. Detailed data is kept for 90 days and daily
            summaries for a year. We record clicks and other actions for every visitor, unless your browser sends a
            Global Privacy Control signal. We count basic visit statistics for every visitor: pages visited, time on
            page, page speed and errors. This uses no cookies and doesn’t identify you.
          </p>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Our hosting provider sets one strictly necessary cookie. It makes sure every page you load comes from the
            same version of the site. It holds no information about you and expires within 7 days.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 pt-5">
          <h2 className="text-xl font-black text-foreground">6. Privacy questions &amp; deletion requests</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            To ask about your team’s data or request account or roster deletion, email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-bold text-foreground underline underline-offset-2">
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link to="/billing" className={marketingCtaCls("neutral", "md")}>
          Billing &amp; cancellation
        </Link>
        <Link to="/auth" search={{ mode: "signup" }} className={marketingCtaCls("flame", "md")}>
          Start Free
        </Link>
      </div>
    </PublicPageShell>
  );
}
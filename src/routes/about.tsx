import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, X } from "lucide-react";
import { Pill } from "@/components/Bubbles";
import { PublicPageShell, marketingCtaCls } from "@/components/marketing/PublicPageShell";
import { FOUNDER, SUPPORT_EMAIL } from "@/lib/marketingData";
import mark from "@/assets/coachside-mark.jpg.asset.json";

export const Route = createFileRoute("/about")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "About CoachSide — Built by a Basketball Coach for Team Coaches" },
      {
        name: "description",
        content:
          "CoachSide was built by high-school basketball coach Kory Johnson for individual youth, school, club and volunteer coaches running a team.",
      },
      { property: "og:title", content: "About CoachSide — Built by a Basketball Coach" },
      {
        property: "og:description",
        content:
          "Why Kory Johnson built CoachSide, who it is built for, and why it stays focused on individual team coaches.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://coachside.live/about" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://coachside.live/about" }],
  }),
  component: AboutPage,
});

const BUILT_FOR = [
  "Youth and rec basketball coaches",
  "Middle-school and high-school coaches",
  "Club, AAU and travel team coaches",
  "Volunteer and parent coaches running one team",
  "Assistants sharing one team's playbook, locker room and stats",
];

const NOT_FOR = [
  "Athletic departments looking for district-wide enterprise administration",
  "Multi-league registration, fee collection or tournament bracket systems",
  "Organizations needing complex multi-school procurement contracts",
];

function AboutPage() {
  return (
    <PublicPageShell>
      <section className="rounded-[2rem] border-2 border-grape/50 bg-grape/10 p-5 sm:p-8">
        <div className="flex flex-col gap-4">
          <Pill tone="grape" className="self-start">
            About CoachSide
          </Pill>
          <h1 className="text-3xl font-black leading-tight text-foreground sm:text-5xl">
            Built by a coach for the way one coach actually runs a team.
          </h1>
          <p className="max-w-2xl text-base font-semibold leading-relaxed text-muted-foreground sm:text-lg">
            CoachSide puts your plays, your team communication and your game-day stats in one place — priced per team so
            an individual coach can actually afford it.
          </p>
        </div>
      </section>

      <section className="rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-8">
        <div className="grid items-start gap-6 md:grid-cols-[auto_1fr]">
          <div className="flex items-center gap-4 md:flex-col md:items-start">
            {FOUNDER.photoUrl ? (
              <img
                src={FOUNDER.photoUrl}
                alt={FOUNDER.name}
                loading="lazy"
                decoding="async"
                className="h-24 w-24 shrink-0 rounded-3xl border-2 border-grape/50 object-cover"
              />
            ) : (
              <div className="inline-flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border-2 border-grape/50 bg-grape/15 p-2">
                <img src={mark.url} alt="CoachSide" className="h-full w-full rounded-2xl object-cover" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-lg font-black text-foreground">{FOUNDER.name}</div>
              <div className="text-xs font-semibold text-muted-foreground">{FOUNDER.role}</div>
              {FOUNDER.linkedinUrl || FOUNDER.xUrl ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {FOUNDER.linkedinUrl ? (
                    <a
                      href={FOUNDER.linkedinUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full border border-border bg-surface-2 px-3 py-1 text-xs font-bold text-foreground hover:border-grape/70"
                    >
                      LinkedIn
                    </a>
                  ) : null}
                  {FOUNDER.xUrl ? (
                    <a
                      href={FOUNDER.xUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full border border-border bg-surface-2 px-3 py-1 text-xs font-bold text-foreground hover:border-grape/70"
                    >
                      X
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <h2 className="text-2xl font-black text-foreground sm:text-3xl">Why CoachSide exists</h2>
            <p className="text-sm font-semibold leading-relaxed text-muted-foreground sm:text-base">
              I’m Kory Johnson, a high-school basketball coach and the founder of CoachSide. Like most coaches, I was
              juggling whiteboard photos for plays, group texts for players and parents, paper scorebooks or
              spreadsheets for stats, and a separate calendar for practices and games.
            </p>
            <p className="text-sm font-semibold leading-relaxed text-muted-foreground sm:text-base">
              Every piece of coaching lived in a different place, and most coaching software was priced for whole
              athletic departments rather than one coach paying out of pocket for a single team.
            </p>
            <p className="text-sm font-semibold leading-relaxed text-muted-foreground sm:text-base">
              CoachSide brings the Play Maker, Locker Room and GameDay Stats together in one app that works on a phone
              or iPad courtside — free to start, and $6 per module or $15/month per team for everything.
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-[2rem] border-2 border-success/40 bg-surface/85 p-5 sm:p-6">
          <Pill tone="success" className="self-start">
            Who it’s for
          </Pill>
          <h2 className="text-2xl font-black text-foreground">Individual coaches running a team</h2>
          <ul className="flex flex-col gap-2.5">
            {BUILT_FOR.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm font-semibold text-foreground">
                <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-3 rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 sm:p-6">
          <Pill tone="muted" className="self-start">
            Who it’s not primarily for
          </Pill>
          <h2 className="text-2xl font-black text-foreground">Enterprise athletic departments or leagues</h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground">
            Not for athletic departments or leagues looking for enterprise administration — CoachSide is built for the
            coach who runs one team (or a few teams they coach directly).
          </p>
          <ul className="flex flex-col gap-2.5">
            {NOT_FOR.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm font-semibold text-muted-foreground">
                <X aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="flex flex-col items-center gap-4 rounded-[2rem] border-2 border-flame/60 bg-flame/10 p-6 text-center sm:p-8">
        <h2 className="text-2xl font-black text-foreground sm:text-3xl">Ready to try CoachSide with your team?</h2>
        <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-center">
          <Link to="/auth" search={{ mode: "signup" }} className={marketingCtaCls("flame", "lg")}>
            Start Free
          </Link>
          <Link to="/library" className={marketingCtaCls("neutral", "lg")}>
            Explore Plays
          </Link>
        </div>
        <p className="text-xs font-semibold text-muted-foreground">
          Questions? Email{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-bold text-foreground underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </section>
    </PublicPageShell>
  );
}
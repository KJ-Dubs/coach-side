import { Link } from "@tanstack/react-router";
import { Pill } from "@/components/Bubbles";
import { FOUNDER } from "@/lib/marketingData";
import mark from "@/assets/coachside-mark.jpg.asset.json";

export function FounderSection() {
  return (
    <section
      aria-labelledby="founder-title"
      className="rounded-[2rem] border-2 border-grape/40 bg-surface/85 p-5 shadow-xl shadow-background/40 sm:p-8"
    >
      <div className="grid items-center gap-6 md:grid-cols-[auto_1fr]">
        <div className="flex items-center gap-4 md:flex-col md:items-start">
          {FOUNDER.photoUrl ? (
            <img
              src={FOUNDER.photoUrl}
              alt={FOUNDER.name}
              loading="lazy"
              decoding="async"
              className="h-20 w-20 shrink-0 rounded-3xl border-2 border-grape/50 object-cover sm:h-24 sm:w-24"
            />
          ) : (
            <div className="inline-flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl border-2 border-grape/50 bg-grape/15 p-2 sm:h-24 sm:w-24">
              <img
                src={mark.url}
                alt="CoachSide"
                loading="lazy"
                decoding="async"
                className="h-full w-full rounded-2xl object-cover"
              />
            </div>
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-base font-black text-foreground">{FOUNDER.name}</span>
            <span className="text-xs font-semibold text-muted-foreground">{FOUNDER.role}</span>
            {FOUNDER.linkedinUrl || FOUNDER.xUrl ? (
              <div className="mt-1 flex flex-wrap gap-2">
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
          <Pill tone="grape" className="self-start">
            Built by a coach
          </Pill>
          <h2 id="founder-title" className="text-2xl font-black leading-tight text-foreground sm:text-3xl">
            I built CoachSide for the way one coach actually runs a team.
          </h2>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground sm:text-base">
            I’m Kory Johnson, a high-school basketball coach and the founder of CoachSide. Coaching had turned into a
            mix of whiteboard photos, group texts, paper scorebooks and stat sheets, schedules, and separate apps that
            never talked to each other.
          </p>
          <p className="text-sm font-semibold leading-relaxed text-muted-foreground sm:text-base">
            The goal with CoachSide is simple: give one coach one place to build the play, run the team and handle
            game day — without paying for enterprise athletic-department software you don’t need.
          </p>
          <div className="pt-1">
            <Link
              to="/about"
              className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface-2 px-4 py-2 text-xs font-bold text-foreground transition-colors hover:border-grape/70"
            >
              Read more about CoachSide →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
import { Suspense, lazy, useEffect, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Crosshair,
  PencilRuler,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { trackAnon, type AnonEvent } from "@/lib/funnel";
import { Pill } from "@/components/Bubbles";
import { InstallAppPill } from "@/components/InstallApp";
import { PublicFooter, marketingCtaCls, type CtaTone } from "@/components/marketing/PublicPageShell";
import { MODULES, type ModuleKey } from "@/lib/entitlements";
import { cn } from "@/lib/utils";
import wordmark from "@/assets/coachside-wordmark.png.asset.json";

const LandingBelowFold = lazy(() => import("@/components/marketing/LandingBelowFold"));

const track = (e: AnonEvent) => () => void trackAnon(e);

/** Sign up, then continue straight to `next` (preserved through auth). */
function SignupCta({
  next,
  event,
  tone = "flame",
  size = "md",
  className,
  children,
}: {
  next?: string;
  event: AnonEvent;
  tone?: CtaTone;
  size?: "sm" | "md" | "lg";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to="/auth"
      search={next ? { mode: "signup", next } : { mode: "signup" }}
      onClick={track(event)}
      className={marketingCtaCls(tone, size, className)}
    >
      {children}
    </Link>
  );
}

function ExplorePlays({ size = "lg", tone = "neutral", className }: { size?: "sm" | "md" | "lg"; tone?: CtaTone; className?: string }) {
  return (
    <Link to="/library" onClick={track("landing_explore_plays")} className={marketingCtaCls(tone, size, className)}>
      Explore Plays
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* The three primary products.                                        */
/* ------------------------------------------------------------------ */

export type Tone = "grape" | "flame";

export type Product = {
  id: string;
  module: ModuleKey;
  tone: Tone;
  icon: LucideIcon;
  name: string;
  tagline: string;
  tileFree: string;
  tilePaid: string;
  heading: string;
  lead: string;
  free: string[];
  paid: string[];
};

const PRODUCTS: Product[] = [
  {
    id: "playmaker",
    module: "playbook_plus",
    tone: "grape",
    icon: PencilRuler,
    name: "Play Maker + Playbook",
    tagline: "Draw animated basketball plays and keep your team's playbook in one place.",
    tileFree: "Create and animate plays",
    tilePaid: "Save, organize and export your team playbook",
    heading: "Build plays. Organize your playbook.",
    lead: "Draw a play, sequence every action and watch it run before your players ever see it.",
    free: [
      "Create plays in the Play Maker",
      "Draw cuts, screens, passes, dribbles and handoffs",
      "Run animated sequences",
      "Browse the public CoachSide Play Library",
    ],
    paid: [
      "Save CoachSide Library plays to your team",
      "Unlimited saved and custom team plays",
      "Organize plays into team folders",
      "Publish plays to the Library",
      "Export plays as MP4 video",
      "Share organized playbook content with your players",
    ],
  },
  {
    id: "lockerroom",
    module: "team_hub_plus",
    tone: "flame",
    icon: UsersRound,
    name: "Locker Room",
    tagline: "Your team's own space: roster, schedule and everything players need.",
    tileFree: "Roster, player invites and a basic team space",
    tilePaid: "Chat, plans, resources and calendar sync",
    heading: "Run your team from the Locker Room.",
    lead: "Players scan one code and land in a simple team space built around your roster.",
    free: [
      "Create your roster",
      "Player QR and invite-link onboarding",
      "Basic team schedule viewing",
      "Basic Locker Room access",
      "Players see their team and core information",
    ],
    paid: [
      "Team chat and announcements",
      "Plans and assignments",
      "Shared play folders",
      "Resources",
      "Google Calendar sync",
      "Richer parent and family sharing",
      "Player engagement and read-status tools where supported",
    ],
  },
  {
    id: "gameday",
    module: "gameday_plus",
    tone: "grape",
    icon: Crosshair,
    name: "GameDay Stats",
    tagline: "Run the scoreboard free, or track every shot from the court.",
    tileFree: "Scoreboard with score and periods",
    tilePaid: "Tap-the-court player stats and shot charts",
    heading: "Track the game from the court.",
    lead: "Tap where it happened, tap the player, tap the stat. The court never leaves the screen.",
    free: [
      "Game scoreboard",
      "Period and quarter tracking",
      "Team score only",
      "Team fouls and an optional game clock",
      "No individual player stats required",
    ],
    paid: [
      "Tap-the-court location stat tracking",
      "Individual player stats",
      "Made and missed shots",
      "Rebounds, assists and steals",
      "Turnovers, fouls and free throws",
      "Shot charts",
      "Substitution and lineup tracking",
      "Advanced game history and reports",
    ],
  },
];

const TONE = {
  grape: {
    border: "border-grape/50",
    soft: "bg-grape/10",
    icon: "border-grape/50 bg-grape/20 text-grape-bright",
    dot: "text-grape-bright",
  },
  flame: {
    border: "border-flame/50",
    soft: "bg-flame/10",
    icon: "border-flame/50 bg-flame/20 text-flame",
    dot: "text-flame",
  },
} as const;

function ProductTile({ p }: { p: Product }) {
  const m = MODULES[p.module];
  const t = TONE[p.tone];
  const Icon = p.icon;
  return (
    <a
      href={`#${p.id}`}
      className={cn(
        "group flex flex-col gap-4 rounded-3xl border-2 bg-surface/90 p-5 shadow-lg shadow-background/40 transition-colors hover:bg-surface-2/80",
        t.border,
      )}
    >
      <span aria-hidden className={cn("inline-flex h-14 w-14 items-center justify-center rounded-2xl border", t.icon)}>
        <Icon className="h-7 w-7" />
      </span>
      <span className="flex flex-col gap-1.5">
        <span className="text-xl font-black uppercase leading-tight tracking-wide text-foreground">{p.name}</span>
        <span className="text-sm font-semibold leading-relaxed text-muted-foreground">{p.tagline}</span>
      </span>
      <span className="mt-auto flex flex-col overflow-hidden rounded-2xl border border-border/70">
        <span className="flex items-start gap-3 bg-surface-2/60 px-3 py-2.5">
          <span className="w-14 shrink-0 rounded-full bg-success/20 px-2 py-0.5 text-center text-[11px] font-black text-foreground">FREE</span>
          <span className="text-sm font-bold text-foreground">{p.tileFree}</span>
        </span>
        <span className={cn("flex items-start gap-3 border-t border-border/70 px-3 py-2.5", t.soft)}>
          <span className="w-14 shrink-0 rounded-full bg-background/60 px-2 py-0.5 text-center text-[11px] font-black text-foreground">${m.price}/mo</span>
          <span className="text-sm font-bold text-foreground">
            {m.name}: {p.tilePaid}
          </span>
        </span>
      </span>
      <span className="self-start rounded-full bg-background/50 px-3 py-1 text-xs font-bold text-muted-foreground group-hover:text-foreground">
        Free vs paid ↓
      </span>
    </a>
  );
}

/* ------------------------------------------------------------------ */

const NAV = [
  { href: "#playmaker", label: "Play Maker" },
  { href: "#lockerroom", label: "Locker Room" },
  { href: "#gameday", label: "GameDay" },
  { href: "#free-tools", label: "Free tools" },
  { href: "#pricing", label: "Pricing" },
];

export function Landing({ publishedPlayCount = 0 }: { publishedPlayCount?: number }) {
  useEffect(() => {
    void trackAnon("landing_view");
  }, []);

  const products = PRODUCTS as [Product, Product, Product];

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-2 px-3 py-2">
          <a href="#top" className="inline-flex min-h-11 shrink-0 items-center rounded-2xl border border-grape/50 bg-grape/15 px-2.5 py-1">
            <img src={wordmark.url} alt="CoachSide" className="h-7 w-auto sm:h-8" />
          </a>
          <nav aria-label="Sections" className="ml-2 hidden items-center gap-1 lg:flex">
            {NAV.map((n) => (
              <a
                key={n.href}
                href={n.href}
                className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                {n.label}
              </a>
            ))}
            <Link
              to="/about"
              className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              About
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link to="/auth" search={{ mode: "signin" }} className={marketingCtaCls("ghost", "sm")}>
              Sign In
            </Link>
            <SignupCta event="landing_start_free" size="sm">
              Start Free
            </SignupCta>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-3 py-6 sm:gap-10 sm:py-10">
        {/* HERO + THREE PRODUCTS */}
        <section aria-labelledby="hero-title" className="flex flex-col gap-6">
          <div className="flex flex-col items-center gap-4 rounded-[2rem] border-2 border-grape/50 bg-grape/10 px-4 py-6 text-center sm:px-6 sm:py-10">
            <Pill tone="flame">Basketball coaching platform</Pill>
            <h1 id="hero-title" className="max-w-4xl text-3xl font-black leading-[1.08] text-foreground sm:text-5xl lg:text-6xl">
              The playbook, the team and game day, from one place —{" "}
              <span className="inline-block">built for coaches who run one team.</span>
            </h1>
            <p className="text-base font-bold text-muted-foreground sm:text-2xl">
              Build plays. Run your team. Track the game.
            </p>
            <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-center">
              <SignupCta event="landing_start_free" size="lg">
                Start Free
              </SignupCta>
              <ExplorePlays />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Pill tone="success">No credit card required</Pill>
              {publishedPlayCount > 0 ? (
                <Link
                  to="/library"
                  className="inline-flex min-h-9 items-center rounded-full border border-grape/50 bg-grape/15 px-3 py-1 text-xs font-bold text-foreground transition-colors hover:border-grape"
                >
                  {publishedPlayCount} published plays in the CoachSide Library
                </Link>
              ) : null}
            </div>
            <p className="text-xs font-semibold text-muted-foreground">
              Your roster stays yours. CoachSide does not sell player roster data.{" "}
              <Link to="/privacy" className="font-bold text-foreground underline underline-offset-2 hover:text-flame">
                Privacy
              </Link>
            </p>
            <InstallAppPill />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {PRODUCTS.map((p) => (
              <ProductTile key={p.id} p={p} />
            ))}
          </div>
        </section>

        <Suspense
          fallback={
            <div className="rounded-[2rem] border border-border/70 bg-surface/60 p-8 text-center text-sm font-semibold text-muted-foreground">
              Loading CoachSide details…
            </div>
          }
        >
          <LandingBelowFold products={products} />
        </Suspense>
      </main>

      <PublicFooter />
    </div>
  );
}

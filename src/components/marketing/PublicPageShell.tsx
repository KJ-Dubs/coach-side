import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Panel, Pill } from "@/components/Bubbles";
import { cn } from "@/lib/utils";
import wordmark from "@/assets/coachside-wordmark.png.asset.json";
import mark from "@/assets/coachside-mark.jpg.asset.json";

export type CtaTone = "flame" | "grape" | "neutral" | "ghost";
const CTA_TONE: Record<CtaTone, string> = {
  flame: "bg-flame text-accent-foreground border-flame hover:bg-flame/90 shadow-flame/30",
  grape: "bg-grape text-primary-foreground border-grape hover:bg-grape/90 shadow-grape/30",
  neutral: "bg-surface-2 text-foreground border-border hover:border-grape/70",
  ghost: "bg-surface/70 text-muted-foreground border-border/70 hover:text-foreground",
};
const CTA_SIZE = {
  sm: "min-h-11 px-3.5 py-2 text-xs",
  md: "min-h-12 px-5 py-2.5 text-sm",
  lg: "min-h-14 px-6 py-3 text-base",
} as const;

export function marketingCtaCls(tone: CtaTone, size: keyof typeof CTA_SIZE = "md", className?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full border text-center font-bold tracking-wide shadow-lg shadow-background/40 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape",
    CTA_TONE[tone],
    CTA_SIZE[size],
    className,
  );
}

export function PublicFooter() {
  return (
    <footer className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-3 pb-8">
      <Panel className="flex w-full flex-wrap items-center gap-x-2 gap-y-2 p-3">
        <Link to="/" className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-surface-2/70 px-3 py-1.5">
          <img src={mark.url} alt="" aria-hidden loading="lazy" decoding="async" className="h-6 w-6 rounded-lg object-cover" />
          <span className="text-sm font-bold text-foreground">CoachSide</span>
        </Link>
        <Pill tone="muted">coachside.live</Pill>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-1 sm:ml-2">
          <Link to="/library" className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold text-muted-foreground hover:text-foreground">
            Play Library
          </Link>
          <Link to="/about" className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold text-muted-foreground hover:text-foreground">
            About
          </Link>
          <Link to="/privacy" className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold text-muted-foreground hover:text-foreground">
            Privacy
          </Link>
          <Link to="/billing" className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold text-muted-foreground hover:text-foreground">
            Billing
          </Link>
          <Link to="/compare/elite-hoops" className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold text-muted-foreground hover:text-foreground">
            vs Elite Hoops
          </Link>
          <Link to="/compare/icoachbasketball" className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold text-muted-foreground hover:text-foreground">
            vs iCoachBasketball
          </Link>
        </nav>
        <Link
          to="/auth"
          search={{ mode: "signin" }}
          className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold text-muted-foreground hover:text-foreground sm:ml-auto"
        >
          Sign In
        </Link>
      </Panel>
    </footer>
  );
}

export function PublicPageShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-2 px-3 py-2">
          <Link to="/" className="inline-flex min-h-11 shrink-0 items-center rounded-2xl border border-grape/50 bg-grape/15 px-2.5 py-1">
            <img src={wordmark.url} alt="CoachSide" className="h-7 w-auto sm:h-8" />
          </Link>
          <nav aria-label="Primary" className="ml-2 hidden items-center gap-1 md:flex">
            <Link to="/" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground">
              Home
            </Link>
            <Link to="/library" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground">
              Play Library
            </Link>
            <Link to="/about" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground">
              About
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link to="/auth" search={{ mode: "signin" }} className={marketingCtaCls("ghost", "sm")}>
              Sign In
            </Link>
            <Link to="/auth" search={{ mode: "signup" }} className={marketingCtaCls("flame", "sm")}>
              Start Free
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-3 py-6 sm:gap-8 sm:py-10">
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
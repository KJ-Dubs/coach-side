import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ClipboardList,
  Dumbbell,
  FolderOpen,
  LibraryBig,
  ListChecks,
  Lock,
  MessageSquareText,
  Presentation,
  QrCode,
  Sparkles,
  Timer,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { trackAnon, type AnonEvent } from "@/lib/funnel";
import { SocialCTA } from "@/components/SocialCTA";
import { Pill } from "@/components/Bubbles";
import { DemoPlay } from "@/components/marketing/DemoPlay";
import { CoachTestimonials } from "@/components/marketing/CoachTestimonials";
import { FounderSection } from "@/components/marketing/FounderSection";
import { marketingCtaCls, type CtaTone } from "@/components/marketing/PublicPageShell";
import { HOME_FAQS } from "@/lib/marketingData";
import { COMPLETE_NAME, COMPLETE_PRICE, MODULES } from "@/lib/entitlements";
import { cn } from "@/lib/utils";
import shotChart from "@/assets/snapshot-shot-chart.jpg";
import teamStats from "@/assets/snapshot-team-stats.jpg";
import leaders from "@/assets/snapshot-leaders.jpg";
import type { Product, Tone } from "@/components/marketing/Landing";

const track = (e: AnonEvent) => () => void trackAnon(e);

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

const PAIN_ROWS: { before: string; after: string; detail: string; href: string; tone: Tone }[] = [
  {
    before: "Whiteboard photos for plays",
    after: "Play Maker + Playbook",
    detail: "Draw animated sequences once and keep your sets organized in one team playbook.",
    href: "#playmaker",
    tone: "grape",
  },
  {
    before: "Group texts for the team",
    after: "Locker Room",
    detail: "Keep roster, team chat, plans and shared play folders in one place.",
    href: "#lockerroom",
    tone: "flame",
  },
  {
    before: "A spreadsheet or paper scorebook for stats",
    after: "GameDay Stats",
    detail: "Run a free scoreboard or tap the court for player stats, shot charts and game reports.",
    href: "#gameday",
    tone: "grape",
  },
  {
    before: "A separate schedule or calendar",
    after: "Schedule",
    detail: "Keep practices, games and Google Calendar sync right next to your plays and roster.",
    href: "#lockerroom",
    tone: "flame",
  },
];

function SoundFamiliarSection() {
  return (
    <section
      aria-labelledby="pain-title"
      className="rounded-[2rem] border-2 border-border/70 bg-surface/85 p-5 shadow-xl shadow-background/40 sm:p-8"
    >
      <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_1fr] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-4">
          <Pill tone="flame" className="self-start">
            Sound familiar?
          </Pill>
          <div className="flex flex-col gap-2">
            <h2 id="pain-title" className="text-3xl font-black leading-tight text-foreground sm:text-4xl">
              Stop bouncing between separate coaching tools.
            </h2>
            <p className="text-base font-semibold leading-relaxed text-muted-foreground">
              Keep your team’s plays, communication, schedule and game-day tracking in one place.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {PAIN_ROWS.map((row) => (
              <a
                key={row.before}
                href={row.href}
                className="group flex flex-col gap-1.5 rounded-2xl border border-border/70 bg-surface-2/60 p-4 transition-colors hover:border-grape/60"
              >
                <div className="flex flex-wrap items-center gap-2 text-sm font-black text-foreground">
                  <span className="text-muted-foreground line-through decoration-border">{row.before}</span>
                  <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-flame" />
                  <span className={row.tone === "grape" ? "text-grape-bright" : "text-flame"}>{row.after}</span>
                </div>
                <p className="text-sm font-semibold leading-relaxed text-muted-foreground">{row.detail}</p>
              </a>
            ))}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2 rounded-3xl border border-grape/40 bg-background/50 p-2 sm:p-3">
          <DemoPlay variant="horns" />
          <span className="self-center rounded-full bg-surface-2/80 px-3 py-1 text-center text-xs font-bold text-muted-foreground">
            One place to build the play, run the team and handle game day
          </span>
        </div>
      </div>
    </section>
  );
}

function CompareColumn({
  kind,
  title,
  price,
  items,
  tone,
}: {
  kind: "free" | "paid";
  title: string;
  price: string;
  items: string[];
  tone: Tone;
}) {
  const t = TONE[tone];
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border p-4",
        kind === "free" ? "border-border/70 bg-surface-2/50" : cn(t.border, t.soft),
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider",
            kind === "free" ? "bg-success/20 text-foreground" : "bg-background/60 text-foreground",
          )}
        >
          {kind === "paid" ? <Lock aria-hidden className="h-3.5 w-3.5" /> : null}
          {title}
        </span>
        <span className="rounded-full bg-background/50 px-3 py-1 text-sm font-black text-foreground">{price}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((it) => (
          <li key={it} className="flex items-start gap-2 text-sm font-semibold leading-snug text-foreground">
            <Check aria-hidden className={cn("mt-0.5 h-4 w-4 shrink-0", kind === "free" ? "text-success" : t.dot)} />
            <span>{it}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProductSection({
  p,
  index,
  cta,
  visual,
  reverse,
}: {
  p: Product;
  index: number;
  cta: ReactNode;
  visual: ReactNode;
  reverse?: boolean;
}) {
  const m = MODULES[p.module];
  const t = TONE[p.tone];
  const Icon = p.icon;
  return (
    <section
      id={p.id}
      aria-labelledby={`${p.id}-title`}
      className={cn("scroll-mt-20 rounded-[2rem] border-2 bg-surface/80 p-5 shadow-xl shadow-background/40 sm:p-8", t.border)}
    >
      <div className={cn("grid items-start gap-6 lg:grid-cols-[1.15fr_1fr] lg:gap-8", reverse && "lg:[&>*:first-child]:order-2")}>
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <span aria-hidden className={cn("inline-flex h-11 w-11 items-center justify-center rounded-2xl border", t.icon)}>
              <Icon className="h-5 w-5" />
            </span>
            <Pill tone={p.tone}>
              {String(index).padStart(2, "0")} · {p.name}
            </Pill>
          </div>
          <div className="flex flex-col gap-2">
            <h2 id={`${p.id}-title`} className="text-3xl font-black leading-tight text-foreground sm:text-4xl">
              {p.heading}
            </h2>
            <p className="text-base font-semibold leading-relaxed text-muted-foreground sm:text-lg">{p.lead}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CompareColumn kind="free" title="Free" price="$0" items={p.free} tone={p.tone} />
            <CompareColumn kind="paid" title={m.name} price={`$${m.price}/month`} items={p.paid} tone={p.tone} />
          </div>
          <div>{cta}</div>
        </div>
        <div className="min-w-0">{visual}</div>
      </div>
    </section>
  );
}

function Shot({
  src,
  alt,
  caption,
  className,
  imgClassName = "aspect-[4/5]",
}: {
  src: string;
  alt: string;
  caption: string;
  className?: string;
  imgClassName?: string;
}) {
  return (
    <figure className={cn("flex flex-col gap-1.5 rounded-2xl border border-border/70 bg-surface-2/60 p-1.5", className)}>
      <img src={src} alt={alt} loading="lazy" decoding="async" className={cn("w-full rounded-xl object-cover object-top", imgClassName)} />
      <figcaption className="self-center rounded-full bg-background/60 px-3 py-0.5 text-[11px] font-bold text-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}

function LockerPreview() {
  const rows: { label: string; note: string; icon: LucideIcon; paid: boolean }[] = [
    { label: "Roster", note: "12 players joined", icon: UsersRound, paid: false },
    { label: "Schedule", note: "Thu · Practice 4:30 PM", icon: CalendarDays, paid: false },
    { label: "Team Chat", note: "Coach: Film at 3:45 tomorrow", icon: MessageSquareText, paid: true },
    { label: "Plans", note: "Review Horns Flex before Friday", icon: ListChecks, paid: true },
    { label: "Playbook", note: "Shared folder · Press Break", icon: FolderOpen, paid: true },
  ];
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-2 rounded-[2rem] border-2 border-flame/40 bg-background/70 p-3 shadow-xl shadow-background/50">
      <div className="flex items-center justify-between rounded-2xl bg-surface-2/80 px-3 py-2">
        <span className="text-sm font-black text-foreground">East High · Locker Room</span>
        <span className="rounded-full bg-flame/20 px-2 py-0.5 text-[10px] font-black uppercase text-foreground">Preview</span>
      </div>
      {rows.map((r) => {
        const Icon = r.icon;
        return (
          <div key={r.label} className="flex items-center gap-3 rounded-2xl border border-border/60 bg-surface/80 px-3 py-2.5">
            <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-flame/40 bg-flame/15 text-flame">
              <Icon className="h-4 w-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-black text-foreground">{r.label}</span>
              <span className="truncate text-xs font-semibold text-muted-foreground">{r.note}</span>
            </span>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black uppercase",
                r.paid ? "bg-flame/20 text-foreground" : "bg-success/20 text-foreground",
              )}
            >
              {r.paid ? MODULES.team_hub_plus.name : "Free"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

const FREE_TOOLS: { title: string; body: string; note?: string; icon: LucideIcon }[] = [
  { title: "Coach's Board", body: "Draw up plays quickly during practice, timeouts or meetings.", icon: Presentation },
  {
    title: "Scoreboard Mode",
    body: "Run a game with score and period tracking, no individual player stats needed.",
    note: `Player and location stats are available with ${MODULES.gameday_plus.name}.`,
    icon: Timer,
  },
  { title: "Drill Maker", body: "Build and save basketball drills visually.", icon: Dumbbell },
  {
    title: "Practice Planner",
    body: "Organize your drills into practice plans.",
    note: `CoachSide AI Assistant can suggest practice plans with Complete.`,
    icon: ClipboardList,
  },
  { title: "Roster + Player Onboarding", body: "Create teams and rosters, then invite players with a QR code or link.", icon: QrCode },
  { title: "Public Play Library", body: "Browse basketball plays from CoachSide and other coaches.", icon: LibraryBig },
  { title: "Basic Schedule", body: "View games and practices for your team.", icon: CalendarDays },
];

const AI_EXAMPLES = [
  "Add this schedule from a photo",
  "Add players to my roster",
  "What games are next week?",
  "Help build a practice plan",
];

type Tier = { name: string; price: number; summary: string; tone: "free" | Tone };

const TIERS: Tier[] = [
  {
    name: "Free Core",
    price: 0,
    summary: "Play Maker basics, Coach's Board, score-only GameDay, drill and practice tools, roster and basic schedule.",
    tone: "free",
  },
  { name: MODULES.playbook_plus.name, price: MODULES.playbook_plus.price, summary: "Full Playbook: save, organize, publish and export plays.", tone: "grape" },
  { name: MODULES.team_hub_plus.name, price: MODULES.team_hub_plus.price, summary: "Full Locker Room and team coordination.", tone: "flame" },
  { name: MODULES.gameday_plus.name, price: MODULES.gameday_plus.price, summary: "Location-based player stat tracking and analytics.", tone: "grape" },
];

const GLANCE: { feature: string; plan: string; free: boolean }[] = [
  { feature: "Create and animate plays", plan: "Free", free: true },
  { feature: "Coach's Board, Drill Maker, Practice Planner", plan: "Free", free: true },
  { feature: "Roster, player invites, basic schedule", plan: "Free", free: true },
  { feature: "Scoreboard: score, periods, team fouls", plan: "Free", free: true },
  { feature: "Save, organize, publish and export team plays", plan: MODULES.playbook_plus.name, free: false },
  { feature: "Team chat, plans, resources, calendar sync", plan: MODULES.team_hub_plus.name, free: false },
  { feature: "Tap-the-court player stats, shot charts, lineups", plan: MODULES.gameday_plus.name, free: false },
  { feature: "All three paid modules + AI Assistant", plan: COMPLETE_NAME, free: false },
];

function TierCard({ tier }: { tier: Tier }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-3xl border p-4",
        tier.tone === "free" ? "border-success/40 bg-surface-2/60" : cn(TONE[tier.tone].border, "bg-surface-2/60"),
      )}
    >
      <span className="text-sm font-black uppercase tracking-wider text-foreground">{tier.name}</span>
      <span className="flex items-baseline gap-1">
        <span className="text-4xl font-black text-foreground">${tier.price}</span>
        <span className="text-xs font-bold text-muted-foreground">{tier.price === 0 ? "forever" : "/ month per team"}</span>
      </span>
      <span className="text-sm font-semibold leading-relaxed text-muted-foreground">{tier.summary}</span>
    </div>
  );
}

function Pricing() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void trackAnon("landing_pricing_view");
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const moduleTotal = MODULES.playbook_plus.price + MODULES.team_hub_plus.price + MODULES.gameday_plus.price;

  return (
    <section
      ref={ref}
      id="pricing"
      aria-labelledby="pricing-title"
      className="scroll-mt-20 rounded-[2rem] border-2 border-border/70 bg-surface/80 p-5 shadow-xl shadow-background/40 sm:p-8"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <Pill tone="flame">Pricing</Pill>
        <h2 id="pricing-title" className="text-3xl font-black leading-tight text-foreground sm:text-4xl">
          Free to start. Pay only for what you use.
        </h2>
        <div className="flex flex-wrap justify-center gap-2">
          <Pill tone="success">No credit card required</Pill>
          <Pill tone="muted">One monthly charge per team</Pill>
        </div>
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-[1fr_1.1fr]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {TIERS.map((t) => (
            <TierCard key={t.name} tier={t} />
          ))}
        </div>

        <div className="flex flex-col gap-4 rounded-3xl border-2 border-flame bg-flame/10 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-lg font-black uppercase tracking-wider text-foreground">{COMPLETE_NAME}</span>
            <Pill tone="flame">Best value</Pill>
          </div>
          <span className="flex items-baseline gap-1">
            <span className="text-5xl font-black text-foreground">${COMPLETE_PRICE}</span>
            <span className="text-sm font-bold text-muted-foreground">/ month per team</span>
          </span>
          <ul className="flex flex-col gap-2">
            {[
              `${MODULES.playbook_plus.name}, ${MODULES.team_hub_plus.name} and ${MODULES.gameday_plus.name}`,
              `$${moduleTotal} of modules for $${COMPLETE_PRICE}`,
              "One recurring charge for the whole team",
            ].map((it) => (
              <li key={it} className="flex items-start gap-2 text-sm font-bold text-foreground">
                <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-flame" />
                <span>{it}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-3 rounded-2xl border border-grape/50 bg-background/50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles aria-hidden className="h-4 w-4 text-grape-bright" />
              <span className="text-sm font-black text-foreground">CoachSide AI Assistant</span>
              <Pill tone="grape">Included</Pill>
            </div>
            <span className="text-sm font-semibold text-muted-foreground">
              Included with Complete. Ask about your roster, schedule and games, or get coaching help.
            </span>
            <ul className="flex flex-wrap gap-2">
              {AI_EXAMPLES.map((p) => (
                <li
                  key={p}
                  className="rounded-2xl rounded-bl-md border border-grape/40 bg-grape/10 px-3 py-1.5 text-xs font-semibold text-foreground"
                >
                  “{p}”
                </li>
              ))}
            </ul>
          </div>
          <p className="rounded-2xl border border-border/60 bg-background/40 px-3 py-2 text-xs font-semibold text-muted-foreground">
            Cancel from Membership; access remains through the paid period.{" "}
            <Link to="/billing" className="font-bold text-foreground underline underline-offset-2 hover:text-flame">
              Billing &amp; cancellation
            </Link>
          </p>
        </div>
      </div>

      <div className="mt-6 overflow-x-auto rounded-3xl border border-border/70">
        <div className="bg-surface-2/80 px-4 py-2.5">
          <span className="text-sm font-black uppercase tracking-wider text-foreground">Free vs paid at a glance</span>
        </div>
        <table className="w-full text-left">
          <caption className="sr-only">Which CoachSide features are free and which plan includes each paid feature</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Feature</th>
              <th scope="col">Plan</th>
            </tr>
          </thead>
          <tbody>
            {GLANCE.map((row) => (
              <tr key={row.feature} className="border-t border-border/60">
                <th scope="row" className="px-4 py-3 text-sm font-semibold text-foreground">
                  {row.feature}
                </th>
                <td className="w-px whitespace-nowrap px-4 py-3 text-right">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-black",
                      row.free ? "bg-success/20 text-foreground" : "bg-flame/20 text-foreground",
                    )}
                  >
                    {row.free ? <Check aria-hidden className="h-3.5 w-3.5" /> : <Lock aria-hidden className="h-3.5 w-3.5" />}
                    {row.plan}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
        <SignupCta event="landing_start_free" size="lg" className="w-full sm:w-auto">
          Start Free
        </SignupCta>
        <SignupCta next="/membership" event="landing_membership_options" tone="neutral" size="lg" className="w-full sm:w-auto">
          See Membership Options
        </SignupCta>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-xs font-semibold text-muted-foreground">
        <span>Payments processed by Square.</span>
        <Link to="/billing" className="font-bold text-foreground underline underline-offset-2 hover:text-flame">
          Billing &amp; cancellation
        </Link>
        <Link to="/privacy" className="font-bold text-foreground underline underline-offset-2 hover:text-flame">
          Roster privacy
        </Link>
      </div>
    </section>
  );
}

function HomeFaqSection() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="scroll-mt-20 rounded-[2rem] border-2 border-border/70 bg-surface/80 p-5 shadow-xl shadow-background/40 sm:p-8"
    >
      <div className="flex flex-col gap-2">
        <Pill tone="muted" className="self-start">
          Common questions
        </Pill>
        <h2 id="faq-title" className="text-3xl font-black leading-tight text-foreground sm:text-4xl">
          Questions coaches ask before starting.
        </h2>
      </div>
      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        {HOME_FAQS.map((item) => (
          <div key={item.question} className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-surface-2/60 p-4">
            <dt className="text-base font-black text-foreground">{item.question}</dt>
            <dd className="text-sm font-semibold leading-relaxed text-muted-foreground">{item.answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function LandingBelowFold({ products }: { products: [Product, Product, Product] }) {
  const [playmaker, lockerroom, gameday] = products;

  return (
    <>
      <SoundFamiliarSection />

      <ProductSection
        p={playmaker}
        index={1}
        cta={
          <SignupCta next="/plays/new" event="landing_build_play" tone="grape" size="lg" className="w-full sm:w-auto">
            Try the Play Maker
          </SignupCta>
        }
        visual={
          <div className="flex flex-col gap-2 rounded-3xl border border-grape/40 bg-background/50 p-2 sm:p-3">
            <DemoPlay />
            <span className="self-center rounded-full bg-surface-2/80 px-3 py-1 text-xs font-bold text-muted-foreground">
              Live Play Maker preview
            </span>
          </div>
        }
      />

      <ProductSection
        p={lockerroom}
        index={2}
        reverse
        cta={
          <SignupCta next="/lockerroom" event="landing_setup_team" tone="flame" size="lg" className="w-full sm:w-auto">
            See the Locker Room
          </SignupCta>
        }
        visual={<LockerPreview />}
      />

      <ProductSection
        p={gameday}
        index={3}
        cta={
          <SignupCta next="/games/new" event="landing_start_free" tone="grape" size="lg" className="w-full sm:w-auto">
            Start a Free Game
          </SignupCta>
        }
        visual={
          <div className="grid grid-cols-2 gap-2">
            <Shot
              src={shotChart}
              alt="CoachSide shot chart with makes and misses"
              caption="Shot chart"
              className="col-span-2"
              imgClassName="aspect-[4/3] object-center"
            />
            <Shot src={teamStats} alt="CoachSide team season stats screen" caption="Team stats" />
            <Shot src={leaders} alt="CoachSide season leaders screen" caption="Leaders" />
          </div>
        }
      />

      <CoachTestimonials items={[]} />

      <section
        id="free-tools"
        aria-labelledby="free-tools-title"
        className="scroll-mt-20 rounded-[2rem] border-2 border-success/30 bg-surface/80 p-5 shadow-xl shadow-background/40 sm:p-8"
      >
        <div className="flex flex-col gap-2">
          <Pill tone="success" className="self-start">
            Free
          </Pill>
          <h2 id="free-tools-title" className="text-3xl font-black leading-tight text-foreground sm:text-4xl">
            More tools included free.
          </h2>
        </div>
        <ul className="mt-5 grid gap-x-8 sm:grid-cols-2">
          {FREE_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <li key={tool.title} className="flex items-start gap-3 border-t border-border/60 py-4">
                <span aria-hidden className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-success/40 bg-success/10 text-success">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-base font-black text-foreground">{tool.title}</span>
                  <span className="text-sm font-semibold leading-relaxed text-muted-foreground">{tool.body}</span>
                  {tool.note ? (
                    <span className="mt-1 self-start rounded-full bg-grape/15 px-2.5 py-0.5 text-xs font-bold text-foreground">
                      {tool.note}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <Pricing />

      <FounderSection />

      <HomeFaqSection />

      <section
        aria-labelledby="final-title"
        className="flex flex-col items-center gap-4 rounded-[2rem] border-2 border-flame/60 bg-flame/10 p-6 text-center shadow-xl shadow-background/40 sm:p-10"
      >
        <h2 id="final-title" className="max-w-3xl text-3xl font-black leading-tight text-foreground sm:text-4xl">
          Start free today. Upgrade only when you need more.
        </h2>
        <div className="grid w-full gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-center">
          <SignupCta event="landing_setup_team" size="lg">
            Create Free Coach Account
          </SignupCta>
          <ExplorePlays />
        </div>
        <Pill tone="success">No credit card required</Pill>
      </section>

      <SocialCTA />
    </>
  );
}
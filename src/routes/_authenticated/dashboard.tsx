import { TipInterstitial } from "@/components/TipInterstitial";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BubbleButton, EmptyState, InfoList, InfoPanel, Label, Panel, PrimaryCTA } from "@/components/Bubbles";
import { fetchTeamEvents, fetchGames, logoSignedUrl } from "@/lib/data";
import { isActiveGameRecord } from "@/lib/gameLifecycle";
import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { fetchMyMemberships, isCoachRole } from "@/lib/locker";
import { useMe } from "@/lib/useMe";
import { PlayerQrPanel } from "@/components/PlayerQrPanel";
import { useAccess, resolveRole } from "@/lib/access";
import { consumePendingInvite, peekPendingInvite } from "@/lib/pendingInvite";
import { fetchOnboarding } from "@/lib/onboarding";
import { TrialStatus } from "@/components/billing/TrialStatus";
import { HelpCard, ProgressCard } from "@/components/ProgressCard";
import { HomeTipCard } from "@/components/HomeTipCard";
import { EnablePushCard, NOTIFY_HANDOFF_COPY, useNotifyHandoff } from "@/components/EnablePushCard";
import { InstallBanner } from "@/components/InstallApp";
import { useCurrentTeam } from "@/lib/teamContext";
import { PlayOfTheDayCard } from "@/components/community/PlayOfTheDayCard";
import { FollowedCreators } from "@/components/community/FollowedCreators";
import { AttendancePrompt } from "@/components/attendance/AttendanceControls";
import { TeamStatusPills } from "@/components/team/TeamSeason";
import { isArchivedTeam, splitSeasons } from "@/lib/teamSeason";
import {
  COMPLETE_BLURB,
  COMPLETE_NAME,
  COMPLETE_PRICE,
  MODULE_LIST,
  useEntitlement,
} from "@/lib/entitlements";

/**
 * Players and parents land in the Locker Room instead of the coach dashboard.
 * Authority comes from the database memberships only, never device state.
 */
function useRedirectPlayersToLockerRoom() {
  const navigate = useNavigate();
  const { access, loading } = useAccess();
  const memberships = useQuery({ queryKey: ["my-memberships"], queryFn: fetchMyMemberships });
  const rows = memberships.data ?? [];
  const role = resolveRole(access);
  const membershipPlayerOnly = rows.length > 0 && rows.every((m) => !isCoachRole(m.role));
  const playerOnly = !loading && (role.isPlayerOnly || (!role.isCoach && membershipPlayerOnly));
  useEffect(() => {
    // A player still mid-invite finishes that flow first.
    if (!playerOnly) return;
    const pending = consumePendingInvite();
    if (pending) {
      navigate({ to: "/join/$token", params: { token: pending }, replace: true });
      return;
    }
    if (playerOnly) navigate({ to: "/lockerroom", replace: true });
  }, [playerOnly, navigate]);
  return { isCoach: role.isCoach && !playerOnly, membershipsReady: memberships.isSuccess, membershipCount: rows.length, accessLoading: loading };
}

/** Brand-new, empty coach accounts (no onboarding row yet, or mid-wizard) go to the setup guide. */
function useFirstSignInRedirect(gate: ReturnType<typeof useRedirectPlayersToLockerRoom>, teamCount: number, teamsLoading: boolean) {
  const navigate = useNavigate();
  const ob = useQuery({ queryKey: ["onboarding"], queryFn: fetchOnboarding });
  const ready = !gate.accessLoading && gate.membershipsReady && !teamsLoading && ob.isSuccess;
  useEffect(() => {
    if (!ready || !gate.isCoach) return;
    if (peekPendingInvite()) return;
    const row = ob.data;
    if (row?.status === "in_progress" || (!row && gate.membershipCount === 0 && teamCount === 0)) {
      navigate({ to: "/welcome", replace: true });
    }
  }, [ready, gate.isCoach, gate.membershipCount, teamCount, ob.data, navigate]);
}

export const Route = createFileRoute("/_authenticated/dashboard")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Coach Dashboard — CoachSide" },
      {
        name: "description",
        content: "Your playbook, playmaker, locker room and game-day court in one calm launchpad.",
      },
      { property: "og:title", content: "Coach Dashboard — CoachSide" },
      { property: "og:description", content: "Your basketball coaching home base." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

function UpNext({ teamId }: { teamId: string | null }) {
  const events = useQuery({
    queryKey: ["team-events", teamId],
    queryFn: () => fetchTeamEvents(teamId!),
    enabled: !!teamId,
  });
  const now = Date.now();
  const next = (events.data ?? [])
    .filter((e) => new Date(e.starts_at).getTime() >= now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];

  return (
    <Panel className="grid gap-4 px-4 py-4 text-center sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:text-left">
      <div className="min-w-0">
        <Label>Up next</Label>
        {next ? (
          <div className="mt-2 min-w-0">
            <h2 className="break-words text-lg font-black leading-tight text-foreground sm:text-xl">
              {next.title}
            </h2>
            <p className="mt-1 text-sm font-semibold text-muted-foreground">
              {new Date(next.starts_at).toLocaleString(undefined, {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
            {next.location ? <p className="text-sm font-semibold text-muted-foreground">{next.location}</p> : null}
          </div>
        ) : <p className="mt-2 text-sm font-semibold text-muted-foreground">Nothing scheduled</p>}
      </div>
      <Link to="/lockerroom" search={{ area: "schedule" }} className="w-full max-w-[360px] justify-self-center sm:w-auto sm:justify-self-end">
        <BubbleButton size="sm" tone="neutral" className="w-full justify-center sm:w-auto">
          Calendar
        </BubbleButton>
      </Link>
    </Panel>
  );
}

/**
 * Game day gets its own card. It only points at the existing Live Game entry,
 * so the start flow (Live Game → Starting 5 → court) is untouched.
 */
function TodayStrip({ teamId }: { teamId: string | null }) {
  const events = useQuery({
    queryKey: ["team-events", teamId],
    queryFn: () => fetchTeamEvents(teamId!),
    enabled: !!teamId,
  });
  const today = new Date().toDateString();
  const game = (events.data ?? []).find(
    (e) =>
      (e.event_type === "game" || e.kind === "game") &&
      new Date(e.starts_at).toDateString() === today,
  );

  if (!game) return <UpNext teamId={teamId} />;

  return (
    <Panel className="grid gap-4 border-flame/60 bg-flame/10 px-4 py-4 text-center sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:text-left">
      <div className="min-w-0">
        <Label>Game today</Label>
        <h2 className="mt-2 break-words text-xl font-black leading-tight text-foreground">{game.opponent ? `vs ${game.opponent}` : game.title}</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">{new Date(game.starts_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}{game.location ? ` · ${game.location}` : ""}</p>
      </div>
      <Link to="/games/new" className="w-full max-w-[360px] justify-self-center sm:w-auto sm:justify-self-end">
        <BubbleButton tone="flame" size="lg" className="min-h-14 w-full justify-center sm:w-auto">
          ▶ Start Live Game
        </BubbleButton>
      </Link>
    </Panel>
  );
}

/** Membership prompt. Hidden once a team holds all three modules. */
function MembershipCard({ teamId }: { teamId: string | null }) {
  const entitlement = useEntitlement(teamId);
  if (entitlement.complete || entitlement.trialActive) return null;
  return (
    <Panel className="flex flex-col items-center gap-3 text-center">
      <h2 className="text-xl font-black text-foreground">{COMPLETE_NAME}</h2>
      <span className="text-2xl font-black leading-tight text-flame">
        ${COMPLETE_PRICE}/month · all three modules
      </span>
      <InfoList items={[
        ...MODULE_LIST.map((m) => `${m.name} — $${m.price}/month`),
        COMPLETE_BLURB,
        entitlement.enforced ? "One monthly charge for this team." : "Memberships are not switched on yet — everything stays open.",
      ]} tone="flame" />
      <PrimaryCTA><Link to="/membership"><BubbleButton tone="flame">See membership options</BubbleButton></Link></PrimaryCTA>
    </Panel>
  );
}

function Dashboard() {
  const gate = useRedirectPlayersToLockerRoom();
  const { isCoach } = gate;
  const me = useMe();
  useFirstSignInRedirect(gate, me.teams.length, me.loading);
  const handoff = useNotifyHandoff();
  const { teams, team, teamId, setTeam } = useCurrentTeam();
  const games = useQuery({ queryKey: ["games"], queryFn: fetchGames });
  const teamLogo = useQuery({
    queryKey: ["team-logo", team?.id],
    queryFn: () => logoSignedUrl(team?.logo_url),
    enabled: !!team?.logo_url,
  });

  const live = (games.data ?? []).filter((g) => g.status !== "final" && g.team_id === teamId && isActiveGameRecord(g));
  const greeting = me.profile?.full_name?.split(" ")[0] || "Coach";

  return (
    <AppShell
      title={`Welcome back, ${greeting}`}
      subtitle={team ? `${team.name} · ${team.season}` : (me.org?.name ?? "Your basketball program")}
      logoUrl={teamLogo.data ?? null}
      balancedTitle
    >
      {isCoach ? <TipInterstitial dest="dashboard" /> : null}
      <div className="space-y-4">
      {/* Activation first: install, then the notification handoff once installed. */}
      {isCoach ? <InstallBanner /> : null}
      {isCoach && handoff.show ? (
        <EnablePushCard highlight intro={NOTIFY_HANDOFF_COPY} surface="dashboard_handoff" onLater={handoff.later} />
      ) : null}
      {isCoach ? <AttendancePrompt /> : null}
      <Panel className="flex flex-col items-center gap-3 px-4 py-4 text-center">
        <div className="min-w-0">
          <Label>Current team</Label>
          <h2 className="mt-2 break-words text-xl font-black text-foreground">{team ? team.name : "No team yet"}</h2>
          {team ? <p className="text-sm font-semibold text-muted-foreground">{team.season}</p> : null}
          {team ? <div className="mt-2 flex flex-wrap justify-center gap-2"><TeamStatusPills team={team} /></div> : null}
        </div>
        <div className="flex w-full max-w-[360px] flex-col items-stretch gap-2">
          {teams.length > 1 ? (
            <>
              {splitSeasons(teams).active
                .filter((t) => t.id !== teamId)
                .slice(0, 4)
                .map((t) => (
                  <BubbleButton key={t.id} size="sm" tone="neutral" className="w-full justify-center text-center" onClick={() => setTeam(t.id)}>
                    Switch to {t.name}{t.is_training_team ? " · Training" : ""}
                  </BubbleButton>
                ))}
              {splitSeasons(teams).archived.filter((t) => t.id !== teamId).length ? (
                <details className="rounded-2xl border border-border/70 bg-surface-2/50 p-2 text-left">
                  <summary className="cursor-pointer text-center text-xs font-black uppercase tracking-wide text-muted-foreground">Past Seasons</summary>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {splitSeasons(teams).archived.filter((t) => t.id !== teamId).map((t) => (
                      <BubbleButton key={t.id} size="sm" tone="ghost" className="w-full justify-center text-center" onClick={() => setTeam(t.id)}>
                        {t.name} · {t.season}
                      </BubbleButton>
                    ))}
                  </div>
                </details>
              ) : null}
            </>
          ) : (
            <Link to="/roster" className="w-full">
              <BubbleButton size="sm" tone="neutral" className="w-full justify-center text-center">
                Manage teams
              </BubbleButton>
            </Link>
          )}
        </div>
      </Panel>

      {isCoach ? <HomeTipCard /> : null}

      {live.length ? (
        <Panel className="flex flex-col items-center gap-3 px-4 py-4 text-center">
          <Label>In progress</Label>
          <div className="flex w-full flex-col items-center gap-2.5">
            {live.map((g) => (
              <Link key={g.id} to="/game/$gameId" params={{ gameId: g.id }} className="w-full max-w-[520px]">
                <BubbleButton tone="flame" size="lg" className="min-h-14 w-full justify-center text-center">
                  vs {g.opponent} · Resume Live Court
                </BubbleButton>
              </Link>
            ))}
          </div>
        </Panel>
      ) : null}

      {team && isArchivedTeam(team) ? (
        <Panel className="flex flex-col items-center gap-2 px-4 py-4 text-center">
          <Label>Archived Season</Label>
          <p className="text-sm font-semibold text-muted-foreground">{team.season} is view-only history — no upcoming events or reminders.</p>
          {splitSeasons(teams).active[0] ? (
            <BubbleButton size="sm" tone="grape" onClick={() => setTeam(splitSeasons(teams).active[0]!.id)}>
              Go to {splitSeasons(teams).active[0]!.name}
            </BubbleButton>
          ) : null}
        </Panel>
      ) : (
        <TodayStrip teamId={teamId} />
      )}

      <TrialStatus teamId={teamId} />

      {isCoach ? (
        <div>
          <ProgressCard />
        </div>
      ) : null}

      <div>
        <PlayOfTheDayCard canAdd={isCoach} />
      </div>


      <HelpCard />

      {isCoach && handoff.show ? null : <EnablePushCard />}
      </div>

      <div className="mt-4">
        <MembershipCard teamId={teamId} />
      </div>

      <FollowedCreators />

      {isCoach ? <PlayerQrPanel teams={teams} /> : null}

      <Panel className="mt-4 flex flex-wrap items-center gap-2">
        <Label>Parents & families</Label>
        <InfoPanel className="sm:flex-1">Read-only stats and schedule link. No playbook, no account needed.</InfoPanel>
        <Link to="/locker">
          <BubbleButton size="sm" tone="neutral">
            <KeyRound className="h-4 w-4" aria-hidden />
            Share link
          </BubbleButton>
        </Link>
      </Panel>

      {!teams.length ? (
        <Panel className="mt-4 flex flex-col gap-2">
          <Label>Start here</Label>
          <EmptyState>Try the product first — set up your team whenever you are ready</EmptyState>
          <div className="flex flex-wrap gap-2">
            <Link to="/plays" search={{ tab: "library" }}>
              <BubbleButton tone="grape">Watch a play</BubbleButton>
            </Link>
            <Link to="/plays/new">
              <BubbleButton tone="flame">Build a play</BubbleButton>
            </Link>
            <Link to="/roster">
              <BubbleButton tone="neutral">Set up my team</BubbleButton>
            </Link>
          </div>
        </Panel>
      ) : null}
    </AppShell>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { BubbleButton, Label, Panel, Pill, StatTile } from "@/components/Bubbles";
import { Court } from "@/components/court/Court";
import { EventEditor } from "@/components/court/EventEditor";
import { formatClock, shotValue, zoneOf } from "@/lib/court";
import { scoreFromEvents } from "@/lib/stats";
import {
  createTestGameSession,
  parseTestGameSession,
  TEST_GAME_ID,
  TEST_GAME_STORAGE_KEY,
  TEST_PLAYERS,
  type TestGameSession,
} from "@/lib/testGame";
import type { GameEvent } from "@/lib/types";

const localId = () => `local-${crypto.randomUUID()}`;

export function TestGameTracker() {
  const [session, setSession] = useState<TestGameSession | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [running, setRunning] = useState(false);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const [step, setStep] = useState<"player" | "stat" | null>(null);
  const [activePlayer, setActivePlayer] = useState<string | null>(null);
  const [opponent, setOpponent] = useState(false);
  const [subOut, setSubOut] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [locPick, setLocPick] = useState(false);

  useEffect(() => {
    const stored = parseTestGameSession(localStorage.getItem(TEST_GAME_STORAGE_KEY));
    setSession(stored ?? createTestGameSession());
    setResumed(!!stored);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded && session) localStorage.setItem(TEST_GAME_STORAGE_KEY, JSON.stringify(session));
  }, [loaded, session]);

  useEffect(() => {
    if (!running || !session || session.game.status === "final") return;
    const timer = window.setInterval(() => {
      setSession((current) => current ? {
        ...current,
        game: { ...current.game, clock_seconds: Math.max(0, current.game.clock_seconds - 1) },
      } : current);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, session?.game.status]);

  const players = useMemo(() => new Map(TEST_PLAYERS.map((player) => [player.id, player])), []);
  const onFloor = session?.lineup.map((id) => players.get(id)).filter((player) => !!player) ?? [];
  const bench = TEST_PLAYERS.filter((player) => !session?.lineup.includes(player.id));
  const score = scoreFromEvents(session?.events ?? []);
  const editing = session?.events.find((event) => event.id === editingId) ?? null;

  const withEvents = (current: TestGameSession, events: GameEvent[]): TestGameSession => {
    const nextScore = scoreFromEvents(events);
    return { ...current, events, game: { ...current.game, team_score: nextScore.team, opp_score: nextScore.opp } };
  };

  const resetFlow = () => {
    setPoint(null);
    setStep(null);
    setActivePlayer(null);
    setOpponent(false);
  };

  const addEvent = (type: string) => {
    if (!session || !point || session.game.status === "final") return;
    const isOpp = opponent;
    const isShot = type === "MADE" || type === "MISS";
    const value = isShot ? shotValue(point.x, point.y) : 0;
    const reboundOff = type === "REBOUND_OFF";
    const baseType = reboundOff ? "REBOUND" : type;
    const made = type === "MADE" || type === "FT_MADE";
    const event: GameEvent = {
      id: localId(),
      game_id: TEST_GAME_ID,
      quarter: session.game.quarter,
      clock_seconds: session.game.clock_seconds,
      player_id: isOpp ? null : activePlayer,
      x: point.x,
      y: point.y,
      event_type: isOpp ? `OPP_${baseType}` : baseType,
      result: reboundOff ? "OFF" : baseType === "REBOUND" ? "DEF" : isShot ? `${value}PT` : baseType.startsWith("FT_") ? "FT" : null,
      points: made ? (baseType === "FT_MADE" ? 1 : value) : 0,
      zone: zoneOf(point.x, point.y),
      current_lineup: session.lineup,
      related_event_id: null,
      context: {},
      created_at: new Date().toISOString(),
    };
    setSession((current) => current ? withEvents(current, [...current.events, event]) : current);
    resetFlow();
  };

  const resetSession = () => {
    if (!window.confirm("Discard this local test session and start over? No real game or team is affected.")) return;
    localStorage.removeItem(TEST_GAME_STORAGE_KEY);
    setSession(createTestGameSession());
    setRunning(false);
    setResumed(false);
    setSubOut(null);
    setEditingId(null);
    resetFlow();
    toast.success("Local test session reset");
  };

  if (!session) return <AppShell title="Test Mode"><Panel><Pill tone="muted">Loading local test court…</Pill></Panel></AppShell>;

  return (
    <AppShell
      wide
      title="Test Mode · Local Only"
      subtitle="Full stat practice with generic players — never synced or included in real analytics"
      backTo="/games"
      backLabel="GameDay"
      actions={<Pill className="border-blue/60 bg-blue/20">TEST · NO TEAM WRITES</Pill>}
    >
      <Panel className="mb-2 flex flex-wrap items-center gap-2 border-blue/50">
        <Pill className="border-blue/60 bg-blue/20">Test session</Pill>
        {resumed ? <Pill tone="muted">Resumed from this device</Pill> : <Pill tone="muted">Stored only on this device</Pill>}
        <Pill tone="grape">Generic Opponent</Pill>
        <Link to="/games"><BubbleButton size="sm" tone="neutral">Save locally & Exit</BubbleButton></Link>
        <BubbleButton size="sm" tone="danger" onClick={resetSession}>End / Reset Test</BubbleButton>
      </Panel>

      <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <StatTile label="Test Team" value={score.team} tone="grape" />
        <StatTile label="Opponent" value={score.opp} tone="flame" />
        <StatTile label="Period" value={`Q${session.game.quarter}`} />
        <StatTile label="Clock" value={formatClock(session.game.clock_seconds)} />
        <StatTile label="Events" value={session.events.length} />
      </div>

      <Panel className="mb-2 flex flex-wrap gap-2 p-2">
        <BubbleButton size="sm" tone={running ? "flame" : "grape"} disabled={session.game.clock_seconds === 0 || session.game.status === "final"} onClick={() => setRunning((value) => !value)}>{running ? "Pause" : "Start clock"}</BubbleButton>
        <BubbleButton size="sm" tone="neutral" onClick={() => setSession((current) => current ? { ...current, game: { ...current.game, quarter: current.game.quarter + 1, clock_seconds: current.game.period_minutes * 60 } } : current)}>Next Period</BubbleButton>
        <BubbleButton size="sm" tone="neutral" disabled={!session.events.length} onClick={() => setSession((current) => current ? withEvents(current, current.events.slice(0, -1)) : current)}>Undo Last</BubbleButton>
        {session.game.status === "final" ? (
          <BubbleButton size="sm" tone="flame" onClick={() => setSession((current) => current ? { ...current, game: { ...current.game, status: "live", ended_at: null } } : current)}>Resume Test</BubbleButton>
        ) : (
          <BubbleButton size="sm" tone="flame" onClick={() => { setRunning(false); setSession((current) => current ? { ...current, game: { ...current.game, status: "final", ended_at: new Date().toISOString() } } : current); }}>Finalize Test</BubbleButton>
        )}
      </Panel>

      <div className="grid min-w-0 gap-2 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Court
          className="test-court"
          variant="full"
          zoom="left"
          onCourtPoint={(raw) => {
            const next = { x: raw.x * 2, y: raw.y };
            if (editingId && locPick) {
              setSession((current) => current ? withEvents(current, current.events.map((event) => event.id === editingId ? { ...event, ...next, zone: zoneOf(next.x, next.y) } : event)) : current);
              setLocPick(false);
              return;
            }
            if (session.game.status === "final") return;
            setPoint(next);
            setStep("player");
          }}
          overlay={step ? (
            <div className="absolute inset-x-2 bottom-2 max-h-[75%] overflow-y-auto rounded-2xl border border-grape/60 bg-background/95 p-2 shadow-xl" onPointerDown={(event) => event.stopPropagation()}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Pill tone="flame">{step === "player" ? "Tap player" : opponent ? "Opponent stat" : `Stat for #${players.get(activePlayer ?? "")?.jersey ?? "?"}`}</Pill>
                <BubbleButton size="sm" tone="ghost" onClick={resetFlow}>Cancel</BubbleButton>
              </div>
              {step === "player" ? (
                <div className="flex flex-wrap gap-1.5">
                  {TEST_PLAYERS.map((player) => <BubbleButton key={player.id} size="sm" tone={session.lineup.includes(player.id) ? "grape" : "neutral"} onClick={() => { setActivePlayer(player.id); setOpponent(false); setStep("stat"); }}>#{player.jersey}</BubbleButton>)}
                  <BubbleButton size="sm" tone="flame" onClick={() => { setOpponent(true); setActivePlayer(null); setStep("stat"); }}>Opponent</BubbleButton>
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {(opponent ? ["MADE","MISS","FT_MADE","FT_MISS","REBOUND","TURNOVER","FOUL"] : ["MADE","MISS","FT_MADE","FT_MISS","REBOUND","REBOUND_OFF","ASSIST","STEAL","TURNOVER","BLOCK","FOUL"]).map((type) => (
                    <BubbleButton key={type} size="sm" tone={type === "MADE" || type === "FT_MADE" ? "flame" : "grape"} onClick={() => addEvent(type)}>
                      {type.replaceAll("_", " ")}
                    </BubbleButton>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        />

        <div className="flex min-w-0 flex-col gap-2">
          <Panel className="flex flex-col gap-2 p-2">
            <Label>Substitution · tap OUT then IN</Label>
            <div className="flex flex-wrap gap-1.5">
              {onFloor.map((player) => <BubbleButton key={player.id} size="sm" tone={subOut === player.id ? "flame" : "grape"} onClick={() => setSubOut(player.id)}>#{player.jersey} OUT</BubbleButton>)}
            </div>
            {subOut ? <div className="flex flex-wrap gap-1.5">
              {bench.map((player) => <BubbleButton key={player.id} size="sm" tone="neutral" onClick={() => {
                setSession((current) => {
                  if (!current) return current;
                  const lineup = current.lineup.map((id) => id === subOut ? player.id : id);
                  return { ...current, lineup, subs: [...current.subs, { id: localId(), game_id: TEST_GAME_ID, quarter: current.game.quarter, clock_seconds: current.game.clock_seconds, player_out: subOut, player_in: player.id, lineup_after: lineup, created_at: new Date().toISOString() }] };
                });
                setSubOut(null);
              }}>#{player.jersey} IN</BubbleButton>)}
            </div> : null}
          </Panel>

          <Panel className="flex max-h-[42vh] flex-col gap-1.5 overflow-y-auto p-2">
            <Label>Recent local events · tap to edit</Label>
            {[...session.events].reverse().slice(0, 30).map((event) => (
              <div key={event.id} className="flex items-center gap-1.5 rounded-xl border border-border bg-surface-2/70 p-1.5">
                <BubbleButton size="sm" tone="ghost" className="flex-1 justify-start" onClick={() => { setEditingId(event.id); setLocPick(false); }}>
                  Q{event.quarter} · {event.player_id ? `#${players.get(event.player_id)?.jersey ?? "?"}` : "OPP"} · {event.event_type} {event.result ?? ""}
                </BubbleButton>
                <BubbleButton size="sm" tone="danger" aria-label="Delete local event" onClick={() => setSession((current) => current ? withEvents(current, current.events.filter((row) => row.id !== event.id)) : current)}>×</BubbleButton>
              </div>
            ))}
            {!session.events.length ? <Pill tone="muted">Tap the court, player and stat to begin</Pill> : null}
          </Panel>
        </div>
      </div>

      {editing ? <div className="mt-2"><EventEditor
        key={editing.id}
        event={editing}
        roster={TEST_PLAYERS}
        picking={locPick}
        onPickLocation={() => setLocPick((value) => !value)}
        onSave={(patch) => {
          setSession((current) => current ? withEvents(current, current.events.map((event) => event.id === editing.id ? { ...event, ...patch } : event)) : current);
          setEditingId(null);
          setLocPick(false);
        }}
        onDelete={() => { setSession((current) => current ? withEvents(current, current.events.filter((event) => event.id !== editing.id)) : current); setEditingId(null); }}
        onClose={() => { setEditingId(null); setLocPick(false); }}
      /></div> : null}
    </AppShell>
  );
}

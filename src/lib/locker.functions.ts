import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type {
  Game,
  GameEvent,
  Player,
  Substitution,
  Team,
  TeamEvent,
} from "./types";
import { eligibleGames } from "./gameLifecycle";

const tokenSchema = z.object({ token: z.string().min(6).max(64) });

export type LockerBundle = {
  team: Pick<Team, "id" | "name" | "season" | "head_coach_name" | "assistant_coaches">;
  logoUrl: string | null;
  players: Player[];
  games: Game[];
  events: GameEvent[];
  subs: Substitution[];
  schedule: TeamEvent[];
  /**
   * The current non-final game for this team, with only the records the coach
   * has actually synced to the server. Never includes unsynced device data.
   */
  live: {
    game: Game;
    events: GameEvent[];
    subs: Substitution[];
    /** Newest synced record timestamp, or the game's own creation time. */
    lastSyncedAt: string;
  } | null;
};

/** Public, token-gated read of everything the Locker Room page shows. */
export const getLockerBundle = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => tokenSchema.parse(d))
  .handler(async ({ data }): Promise<string | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: team } = await supabaseAdmin
      .from("teams")
      .select("id,name,season,head_coach_name,assistant_coaches,logo_url,locker_enabled")
      .eq("locker_token", data.token)
      .maybeSingle();

    if (!team || !team.locker_enabled) return null;

    // Data minimization: the public parent link never reads plays or play frames.
    const [players, games, schedule] = await Promise.all([
      supabaseAdmin.from("players").select("*").eq("team_id", team.id).order("jersey"),
      supabaseAdmin
        .from("games")
        .select("*")
        .eq("team_id", team.id)
        .eq("status", "final")
        .order("game_date", { ascending: false }),
      // Public parent link: only team/public events, never staff-only ones.
      supabaseAdmin
        .from("team_events")
        .select("*")
        .eq("team_id", team.id)
        .in("visibility", ["team", "public"])
        .neq("status", "cancelled")
        .order("starts_at", { ascending: true }),
    ]);

    const officialGames = eligibleGames((games.data ?? []) as unknown as Game[]);
    const gameIds = officialGames.map((g) => g.id);

    const [events, subs] = await Promise.all([
      gameIds.length
        ? supabaseAdmin.from("game_events").select("*").in("game_id", gameIds).order("created_at")
        : Promise.resolve({ data: [] }),
      gameIds.length
        ? supabaseAdmin.from("substitutions").select("*").in("game_id", gameIds).order("created_at")
        : Promise.resolve({ data: [] }),
    ]);

    // Current in-progress game (server-synced records only).
    const { data: liveGameRow } = await supabaseAdmin
      .from("games")
      .select("*")
      .eq("team_id", team.id)
      .neq("status", "final")
      .is("trashed_at", null)
      .neq("game_type", "test")
      .order("game_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let live: LockerBundle["live"] = null;
    if (liveGameRow) {
      const [liveEvents, liveSubs] = await Promise.all([
        supabaseAdmin.from("game_events").select("*").eq("game_id", liveGameRow.id).order("created_at"),
        supabaseAdmin.from("substitutions").select("*").eq("game_id", liveGameRow.id).order("created_at"),
      ]);
      const evRows = (liveEvents.data ?? []) as unknown as GameEvent[];
      const sbRows = (liveSubs.data ?? []) as unknown as Substitution[];
      const stamps = [
        ...evRows.map((e) => e.created_at),
        ...sbRows.map((s) => s.created_at),
        (liveGameRow as { created_at?: string }).created_at,
      ].filter((v): v is string => typeof v === "string" && v.length > 0);
      const newest = stamps.length
        ? stamps.reduce((a, b) => (new Date(a).getTime() >= new Date(b).getTime() ? a : b))
        : new Date().toISOString();
      live = {
        game: liveGameRow as unknown as Game,
        events: evRows,
        subs: sbRows,
        lastSyncedAt: newest,
      };
    }

    let logoUrl: string | null = null;
    if (team.logo_url) {
      if (/^https?:\/\//.test(team.logo_url)) {
        logoUrl = team.logo_url;
      } else {
        const signed = await supabaseAdmin.storage
          .from("team-logos")
          .createSignedUrl(team.logo_url, 3600);
        logoUrl = signed.data?.signedUrl ?? null;
      }
    }

    const bundle: LockerBundle = {
      team: {
        id: team.id,
        name: team.name,
        season: team.season,
        head_coach_name: team.head_coach_name,
        assistant_coaches: team.assistant_coaches,
      },
      logoUrl,
      players: (players.data ?? []) as unknown as Player[],
      games: officialGames,
      events: (events.data ?? []) as unknown as GameEvent[],
      subs: (subs.data ?? []) as unknown as Substitution[],
      schedule: (schedule.data ?? []) as unknown as TeamEvent[],
      live,
    };
    // Serialized as JSON so the transport does not need per-field serializers.
    return JSON.stringify(bundle);
  });

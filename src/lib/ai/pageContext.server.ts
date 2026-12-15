/**
 * Turns the page context a browser sent into something the assistant may
 * use. Every id is re-checked here: the team must be one the coach is staff
 * on, players and the game must belong to that team, and the play is read
 * through the coach's own session (row security decides). Anything that
 * fails is dropped silently; a client-supplied id never grants access.
 */
import { getRoster, type Db } from "@/lib/coachside/service";
import {
  AI_CONTEXT_LIMITS,
  pageContextSchema,
  summarizePlaySteps,
  type FrameLike,
  type ResolvedPageContext,
} from "./pageContext";

type Team = { id: string; name: string; season: string | null };

export async function resolvePageContext(
  db: Db,
  userId: string,
  raw: unknown,
  coachTeams: Team[],
): Promise<ResolvedPageContext | null> {
  const parsed = pageContextSchema.safeParse(raw);
  if (!parsed.success) return null;
  const ctx = parsed.data;
  const team = ctx.teamId ? (coachTeams.find((t) => t.id === ctx.teamId) ?? null) : null;

  const out: ResolvedPageContext = {
    page: ctx.page,
    team: team ? { id: team.id, name: team.name, season: team.season } : null,
    scope: ctx.scope ?? null,
    players: [],
    game: null,
    play: null,
    sequence: null,
  };

  if (team && ctx.playerIds?.length) {
    const wanted = new Set(ctx.playerIds);
    const roster = await getRoster(db, team.id, true).catch(() => null);
    out.players = (roster?.players ?? [])
      .filter((p) => wanted.has(p.id))
      .slice(0, AI_CONTEXT_LIMITS.maxPlayers)
      .map((p) => ({ jersey: p.jersey ?? null, name: p.name }));
  }

  if (ctx.gameId) {
    const { data } = await db.from("games").select("id,team_id,opponent,game_date,status").eq("id", ctx.gameId).maybeSingle();
    const game = data as { team_id: string; opponent: string; game_date: string; status: string } | null;
    const gameTeam = game ? coachTeams.find((t) => t.id === game.team_id) : null;
    if (game && gameTeam && (!team || team.id === gameTeam.id)) {
      out.team = { id: gameTeam.id, name: gameTeam.name, season: gameTeam.season };
      out.game = { date: String(game.game_date).slice(0, 10), opponent: game.opponent, status: game.status };
    }
  }

  if (ctx.playId) {
    const { data } = await db.from("plays").select("id,name,category,created_by").eq("id", ctx.playId).maybeSingle();
    const play = data as { id: string; name: string; category: string; created_by: string | null } | null;
    if (play) {
      const { data: frames } = await db.from("play_frames").select("idx,tokens,actions,note").eq("play_id", play.id).order("idx").limit(12);
      const rows = (frames ?? []) as (FrameLike & { note: string | null })[];
      const note = rows.map((r) => r.note).filter(Boolean).join(" ").slice(0, AI_CONTEXT_LIMITS.maxNoteChars);
      out.play = {
        name: play.name.slice(0, 80),
        category: play.category,
        yours: play.created_by === userId,
        steps: summarizePlaySteps(rows),
        note: note || null,
      };
      out.sequence = ctx.sequence ?? null;
    }
  }
  return out;
}

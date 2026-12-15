/**
 * What the CoachSide AI Assistant may know about the page a coach is on.
 * Pages hand over a small, explicit set of ids and selections; nothing is
 * read from the screen, the DOM or raw HTML. Ids are hints only: the server
 * re-checks every one against the coach's own access before using it.
 * Pure and browser-safe.
 */
import { z } from "zod";

export const AI_PAGES = [
  "dashboard",
  "stats_overview",
  "stats_team",
  "stats_players",
  "stats_attendance",
  "game_review",
  "games",
  "playbook",
  "play_create",
  "playmaker",
  "play_view",
  "drills",
  "practice",
  "roster",
  "calendar",
  "locker_room",
  "film",
  "membership",
  "other",
] as const;
export type AiPage = (typeof AI_PAGES)[number];

export const AI_PAGE_LABEL: Record<AiPage, string> = {
  dashboard: "Home",
  stats_overview: "Stats",
  stats_team: "Team Stats",
  stats_players: "Player Stats",
  stats_attendance: "Attendance Stats",
  game_review: "Game Review",
  games: "Games",
  playbook: "Playbook",
  play_create: "Create a Play",
  playmaker: "Playmaker",
  play_view: "Play Viewer",
  drills: "Drills",
  practice: "Practice Plans",
  roster: "Roster",
  calendar: "Calendar",
  locker_room: "Locker Room",
  film: "Film Room",
  membership: "Membership",
  other: "CoachSide",
};

const uuid = z.string().uuid();

export const AI_CONTEXT_LIMITS = { maxPlayers: 12, maxPath: 200, maxPlaySteps: 12, maxNoteChars: 400 } as const;

export const pageContextSchema = z
  .object({
    page: z.enum(AI_PAGES),
    /** The route the context was captured on; a context from another route is stale. */
    path: z.string().min(1).max(AI_CONTEXT_LIMITS.maxPath),
    teamId: uuid.nullable().optional(),
    scope: z.enum(["team", "player"]).optional(),
    playerIds: z.array(uuid).max(AI_CONTEXT_LIMITS.maxPlayers).optional(),
    gameId: uuid.optional(),
    playId: uuid.optional(),
    /** 1-based sequence number the coach has selected in a play. */
    sequence: z.number().int().min(1).max(200).optional(),
  })
  .strict();

export type AiPageContext = z.infer<typeof pageContextSchema>;
/** What a page provides; the path is added by the shared hook. */
export type AiPageContextInput = Omit<AiPageContext, "path">;
/** Names shown in the chip only. They never go to the server. */
export type AiContextDisplay = { team?: string | null; play?: string | null; players?: string | null; game?: string | null };

/** Page for a route when the page itself provides nothing more specific. */
export function pageForPath(pathname: string): AiPage {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/stats") return "stats_overview";
  if (p.startsWith("/stats/team")) return "stats_team";
  if (p.startsWith("/stats/players")) return "stats_players";
  if (p.startsWith("/stats/attendance")) return "stats_attendance";
  if (p.startsWith("/review/")) return "game_review";
  if (p.startsWith("/games")) return "games";
  if (p === "/plays/new") return "play_create";
  if (/^\/plays\/[^/]+\/view$/.test(p)) return "play_view";
  if (/^\/plays\/[^/]+$/.test(p)) return "playmaker";
  if (p.startsWith("/plays")) return "playbook";
  if (p.startsWith("/drills")) return "drills";
  if (p.startsWith("/practice")) return "practice";
  if (p.startsWith("/roster")) return "roster";
  if (p.startsWith("/calendar")) return "calendar";
  if (p.startsWith("/locker")) return "locker_room";
  if (p.startsWith("/film")) return "film";
  if (p.startsWith("/membership")) return "membership";
  if (p.startsWith("/dashboard")) return "dashboard";
  return "other";
}

/**
 * The context to send for the route the coach is on now. A context a page
 * provided for a different route (navigation, a closed play, another team's
 * page) is stale and is replaced by the bare page name.
 */
export function currentContext(provided: AiPageContext | null, pathname: string): AiPageContext {
  if (provided && provided.path === pathname) return provided;
  return { page: pageForPath(pathname), path: pathname.slice(0, AI_CONTEXT_LIMITS.maxPath) };
}

/** "Viewing: Team Stats · Aliso Niguel Sophomores" */
export function contextChipLabel(ctx: AiPageContext, display: AiContextDisplay = {}): string {
  const parts = [AI_PAGE_LABEL[ctx.page]];
  const detail = display.play ?? display.game ?? display.players ?? null;
  if (display.team && !display.play) parts.push(display.team);
  if (detail) parts.push(detail);
  return `Viewing: ${parts.join(" · ")}`;
}

export type ResolvedPageContext = {
  page: AiPage;
  team: { id: string; name: string; season: string | null } | null;
  scope: "team" | "player" | null;
  players: { jersey: string | null; name: string }[];
  game: { date: string; opponent: string; status: string } | null;
  play: { name: string; category: string; yours: boolean; steps: string[]; note: string | null } | null;
  sequence: number | null;
};

/** System-prompt lines for a context the server has verified. */
export function contextPromptLines(ctx: ResolvedPageContext | null): string[] {
  if (!ctx)
    return [
      'No page context was shared with this message. If the coach refers to "this page", "this play" or "what I\'m looking at", ask what they mean. Never pretend to see their screen.',
    ];
  const lines = [
    "What the coach has open right now (a short summary CoachSide sent with this message; you cannot see the screen itself):",
    `- Page: ${AI_PAGE_LABEL[ctx.page]}`,
  ];
  if (ctx.team)
    lines.push(
      `- Team on this page: ${ctx.team.name}${ctx.team.season ? `, ${ctx.team.season}` : ""} (team_id ${ctx.team.id}). "This team", "these stats", "this season" mean this team: pass this team_id to the stats, roster and schedule tools.`,
    );
  if (ctx.scope === "player" || ctx.players.length)
    lines.push(
      ctx.players.length
        ? `- Player${ctx.players.length > 1 ? "s" : ""} selected: ${ctx.players.map((p) => `${p.jersey ? `#${p.jersey} ` : ""}${p.name}`).join(", ")}. "This player" / "these players" mean them: use get_player_stats with the player's name or jersey.`
        : "- The page is in single-player view but no player is chosen yet.",
    );
  if (ctx.game)
    lines.push(
      `- Game open: vs ${ctx.game.opponent} on ${ctx.game.date} (${ctx.game.status}). "This game" means it: use get_game_box_score with this date and opponent.`,
    );
  if (ctx.play) {
    lines.push(
      `- Play open: "${ctx.play.name}" (${ctx.play.category})${ctx.play.yours ? "" : ", a play the coach can view but did not create"}.${ctx.sequence ? ` The coach has step ${ctx.sequence} selected.` : ""} This is the last SAVED version; unsaved edits on screen are not included.`,
    );
    if (ctx.play.steps.length) lines.push(`  Saved steps: ${ctx.play.steps.join(" | ")}`);
    if (ctx.play.note) lines.push(`  Coach's note: ${ctx.play.note}`);
  }
  lines.push(
    "Fetch real numbers with the tools; this summary has none. If the coach refers to something on screen that is not listed here, say you only get this summary and ask what they see.",
  );
  return lines;
}

export type FrameLike = {
  tokens?: { id: string; label: string; team?: string }[] | null;
  actions?: { type: string; seq: number; actor?: string; target?: string; option?: unknown }[] | null;
};

/** Short text for a saved play's main-path steps (no geometry). */
export function summarizePlaySteps(frames: FrameLike[]): string[] {
  const out: string[] = [];
  frames.forEach((f, fi) => {
    const label = new Map((f.tokens ?? []).map((t) => [t.id, `${t.team === "defense" ? "X" : ""}${t.label}`]));
    const bySeq = new Map<number, string[]>();
    for (const a of f.actions ?? []) {
      if (a.option) continue;
      const who = a.actor ? (label.get(a.actor) ?? "?") : "?";
      const to = a.target ? ` to ${label.get(a.target) ?? "?"}` : "";
      bySeq.set(a.seq, [...(bySeq.get(a.seq) ?? []), `${who} ${a.type}${to}`]);
    }
    for (const seq of [...bySeq.keys()].sort((a, b) => a - b))
      out.push(`${frames.length > 1 ? `F${fi + 1} ` : ""}${seq}: ${bySeq.get(seq)!.join(", ")}`);
  });
  return out.slice(0, AI_CONTEXT_LIMITS.maxPlaySteps);
}

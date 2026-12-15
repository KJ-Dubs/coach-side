/**
 * Tools the CoachSide AI model may call. Reads go through the shared
 * executor; writes only STAGE a preview the coach must confirm in the app.
 * There is no raw SQL or direct mutation available to the model.
 */
import { tool } from "ai";
import { z } from "zod";
import { executeTool, TOOL_INPUTS } from "@/lib/coachside/executor";
import { CoachSideError, getRoster, requireCoachTeam, type Db } from "@/lib/coachside/service";
import { parseEventDateTime, safeTimeZone, toLocalLabel } from "@/lib/coachside/time";
import { stageAction, existingEventsFor } from "./actions.server";
import { buildEventPreview, buildRosterPreview, previewCounts } from "./preview";
import { AI_LIMITS } from "./limits";
import { findPlaysForCoach } from "@/lib/playFinder.server";
import { gameDetail, gameResults, PLAYER_SORTS, playerStats, teamStats } from "./gamedayStats";
import { loadTeamStats } from "./gamedayStats.server";
import { compilePlaySpec, draftSummary, mirrorSpec, type AiPlayDraft } from "@/lib/aiPlay/compile";
import { AI_PLAY_LIMITS, type PlaySpec } from "@/lib/aiPlay/spec";
import { friendlyAiError } from "./config.server";
import { createPlayDraft } from "./playmaker.server";

type Ctx = {
  db: Db;
  userId: string;
  conversationId: string;
  selectedTeamId: string | null;
  playFinderEnabled: boolean;
  /** AI Playmaker: only present when the feature is on for the selected team. */
  playmaker?: {
    apiKey: string;
    model: string;
    /** The coach's latest message, so their own basketball terms are always honoured. */
    coachText: string;
    /** Latest draft in this conversation, for "change that play" requests. */
    previousSpec: PlaySpec | null;
    logUsage: (usage: { inputTokens: number; outputTokens: number; totalTokens: number }, meta: Record<string, unknown>) => Promise<void>;
  } | null;
};

export type PlayDraftToolOutput =
  | { draft: AiPlayDraft }
  | { clarify: string }
  | { error: { code: string; message: string; problems?: string[] } };

async function guard<T>(
  fn: () => Promise<T>,
): Promise<T | { error: { code: string; message: string } }> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof CoachSideError) {
      const message = e.code === "COACH_ONLY" ? "Only coach accounts can do this." : e.message;
      return { error: { code: e.code, message } };
    }
    if (e instanceof z.ZodError)
      return { error: { code: "INVALID_INPUT", message: "Some details were missing or invalid." } };
    console.error("[ai] tool failed", e instanceof Error ? e.message : e);
    return { error: { code: "SERVER_ERROR", message: "CoachSide could not complete this step." } };
  }
}

const AWAITING = "awaiting_coach_confirmation" as const;

const extractedEvent = z.object({
  event_type: z.enum(["game", "practice", "event"]),
  title: z
    .string()
    .max(120)
    .nullable()
    .describe("e.g. 'vs Mission Viejo' or 'Practice'. Null to auto-title."),
  date: z.string().max(20).nullable().describe("YYYY-MM-DD, or null if unreadable."),
  starts_at: z
    .string()
    .max(20)
    .nullable()
    .describe("Local start time HH:mm (24h), or null if unknown."),
  ends_at: z.string().max(20).nullable().describe("Local end time HH:mm, or null."),
  opponent: z.string().max(80).nullable().describe("Opponent exactly as written, for games."),
  location: z.string().max(160).nullable().describe("Location exactly as written."),
  notes: z.string().max(500).nullable(),
  confidence: z.number().min(0).max(1).describe("How sure you are this row was read correctly."),
});

const extractedPlayer = z.object({
  jersey: z.string().max(6).nullable().describe("Jersey number digits, or null if unreadable."),
  name: z.string().max(80).nullable(),
  position: z.string().max(20).nullable().describe("Only if clearly printed."),
  confidence: z.number().min(0).max(1),
});

const statsRange = {
  team_id: z.string().nullable().optional().describe("Team id (each team id is one season). Omit for the selected team."),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().describe("First game date YYYY-MM-DD."),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().describe("Last game date YYYY-MM-DD."),
  last_n: z.number().int().min(1).max(100).nullable().optional().describe("Only the most recent N final games."),
  opponent: z.string().max(80).nullable().optional().describe("Only games vs this opponent (partial name)."),
  include_scrimmages: z.boolean().nullable().optional().describe("Include finalized scrimmages. Default false; test/trashed/live games are always excluded."),
};

export function buildAssistantTools({ db, userId, conversationId, selectedTeamId, playFinderEnabled, playmaker }: Ctx) {
  // One load per team per reply; every load re-checks coach + Complete access.
  const loaded = new Map<string, ReturnType<typeof loadTeamStats>>();
  const stats = (teamId: string | null | undefined) => {
    const id = teamId || selectedTeamId;
    if (!id) throw new CoachSideError("NO_ACCESS", "Select a team (or name one) before asking about stats.");
    let p = loaded.get(id);
    if (!p) { p = loadTeamStats(db, id); loaded.set(id, p); p.catch(() => loaded.delete(id)); }
    return p;
  };
  const scope = (team: { name: string; season: string | null }) => ({ team: team.name, season: team.season });
  return {
    get_game_results: tool({
      description: "Final GameDay game results for a team/season: every game's score, W/L/T and margin, plus record, points per game, average margin, average win margin and average loss margin. Use for any record, score, win/loss or margin question. Read-only.",
      inputSchema: z.object(statsRange),
      execute: ({ team_id, ...range }) => guard(async () => {
        const { team, bundle } = await stats(team_id);
        return { scope: scope(team), ...gameResults(bundle, range) };
      }),
    }),
    get_team_stats: tool({
      description: "Team and opponent GameDay stats over final games: weighted FG/2PT/3PT/FT/eFG/TS/PPS, 17-zone efficiency rankings, points, rebounds (OREB/DREB), assists, steals, blocks, turnovers, fouls, assist/turnover ratio, per-game averages over fully tracked games, coverage, game-by-game rows, and optional last-N vs earlier comparison. Use for team strengths/weaknesses, trends and practice-plan input. Read-only.",
      inputSchema: z.object({ ...statsRange, compare_last_n: z.number().int().min(1).max(20).nullable().optional().describe("Compare the most recent N games against all earlier games, e.g. 5.") }),
      execute: ({ team_id, compare_last_n, ...range }) => guard(async () => {
        const { team, bundle } = await stats(team_id);
        return { scope: scope(team), ...teamStats(bundle, range, compare_last_n) };
      }),
    }),
    get_player_stats: tool({
      description: "Player GameDay stats over final games. Without `player`: a leaderboard sorted by sort_by (ties share a rank; percentage/PPS sorts need min_attempts, defaults FG/eFG/TS/PPS 10, 2PT 8, 3PT 5, FT 5). With `player` (name or jersey): that player's season line and game log. Use for leaders (turnovers, best 3PT shooter, scoring) and individual questions. Read-only.",
      inputSchema: z.object({
        ...statsRange,
        sort_by: z.enum(PLAYER_SORTS).nullable().optional().describe("pts, ppg, reb, rpg, ast, apg, stl, blk, to, tpg, pf, fg_pct, two_pct, three_pct, ft_pct, efg_pct, ts_pct, pps, three_made, three_att, ast_to."),
        min_attempts: z.number().int().min(0).max(500).nullable().optional(),
        player: z.string().max(80).nullable().optional().describe("Player name or jersey number for one player's stats."),
        limit: z.number().int().min(1).max(25).nullable().optional(),
      }),
      execute: ({ team_id, sort_by, min_attempts, player, limit, ...range }) => guard(async () => {
        const { team, bundle } = await stats(team_id);
        return { scope: scope(team), ...playerStats(bundle, range, { sort_by, min_attempts, player, limit }) };
      }),
    }),
    get_game_box_score: tool({
      description: "One final game's box score: score, team and opponent stats, shot zones and every player's line. Identify it by date and/or opponent; omit both for the most recent game. Read-only.",
      inputSchema: z.object({ team_id: statsRange.team_id, date: statsRange.start_date, opponent: statsRange.opponent }),
      execute: ({ team_id, date, opponent }) => guard(async () => {
        const { team, bundle } = await stats(team_id);
        return { scope: scope(team), ...gameDetail(bundle, { date, opponent }) };
      }),
    }),
    list_teams: tool({
      description:
        "List the coach's CoachSide teams (id, name, season, level, timezone). Read-only.",
      inputSchema: z.object(TOOL_INPUTS.list_teams),
      execute: () => guard(async () => (await executeTool("list_teams", db, userId, {})).data),
    }),
    get_roster: tool({
      description: "Get a team's roster (player id, jersey, name, position, active). Read-only.",
      inputSchema: z.object(TOOL_INPUTS.get_roster),
      execute: (args) =>
        guard(async () => (await executeTool("get_roster", db, userId, args)).data),
    }),
    list_schedule: tool({
      description:
        "List a team's games, practices and events between start_date and end_date (YYYY-MM-DD, inclusive, team timezone). Defaults to today + 60 days. Read-only.",
      inputSchema: z.object(TOOL_INPUTS.list_schedule),
      execute: (args) =>
        guard(async () => {
          const data = (await executeTool("list_schedule", db, userId, args)).data as {
            events: unknown[];
          };
          return { ...data, events: data.events.slice(0, 60), truncated: data.events.length > 60 };
        }),
    }),
    ...(playFinderEnabled ? {
      find_plays: tool({
        description: "Find real authorized plays for the assistant's selected team, the coach's own eligible plays, and the public CoachSide Library. Extract must-have category/concepts/defenses/outcomes/actions/time_pressure from the coach's wording; use optional_query only for preferences. Results are deterministically filtered and ranked with playable links. Read-only; never invent plays or links.",
        inputSchema: z.object({
          query: z.string().min(1).max(500).describe("The coach's original play-finding request."),
          category: z.string().max(40).nullable().optional().describe("Must-have Play Type such as Offense, BLOB, SLOB, Press Break."),
          concepts: z.array(z.string().max(60)).max(6).optional().describe("Must-have saved concepts such as 5 Out or Motion."),
          defenses: z.array(z.string().max(60)).max(6).optional().describe("Must-have defenses such as 2-3 zone or Man to man."),
          outcomes: z.array(z.string().max(60)).max(6).optional().describe("Must-have outcomes such as 3-point look or Rim finish."),
          actions: z.array(z.string().max(60)).max(6).optional().describe("Must-have primary actions such as Backdoor or Ball screen."),
          time_pressure: z.string().max(40).nullable().optional().describe("Exact must-have time pressure, e.g. Under 10 seconds or Last shot."),
          optional_query: z.string().max(200).nullable().optional().describe("Optional preferred keywords used only for ranking, not exclusion."),
          limit: z.number().int().min(1).max(8).optional(),
        }),
        execute: (args) => guard(async () => {
          if (!selectedTeamId) throw new CoachSideError("NO_ACCESS", "Select a coached team before using AI Play Finder.");
          return await findPlaysForCoach(db, userId, selectedTeamId, {
            query: args.query,
            category: args.category,
            concepts: args.concepts,
            defenses: args.defenses,
            outcomes: args.outcomes,
            actions: args.actions,
            timePressure: args.time_pressure,
            optionalQuery: args.optional_query,
            limit: args.limit,
          });
        }),
      }),
    } : {}),
    ...(playmaker ? {
      create_play_draft: tool({
        description: "Create a NEW animated Playmaker play draft from the coach's description (formation, actions, shot), or revise the latest draft in this chat. CoachSide validates it and shows the coach an animated preview card with Save as new play. Nothing is saved and no existing play is touched.",
        inputSchema: z.object({
          request: z.string().min(3).max(AI_PLAY_LIMITS.maxRequestChars).describe("The play the coach wants, in their basketball wording, or the change to make to the latest draft."),
          revise_previous: z.boolean().nullable().optional().describe("True only when changing the latest draft in this chat."),
          mirror_previous: z.boolean().nullable().optional().describe("True when the coach only wants the latest draft mirrored to the other side of the floor."),
          attack_basket: z.enum(["left", "right"]).nullable().optional().describe("Only if the coach names the basket to attack on screen."),
        }),
        execute: async ({ request, revise_previous, mirror_previous, attack_basket }, options): Promise<PlayDraftToolOutput> => {
          try {
            if (mirror_previous && playmaker.previousSpec) {
              // A mirror is exact geometry, not a new idea: no model call.
              const mirrored = compilePlaySpec(mirrorSpec(playmaker.previousSpec), {
                id: crypto.randomUUID(),
                ...(attack_basket ? { attackBasket: attack_basket } : {}),
              });
              if (mirrored.ok) return { draft: mirrored.draft };
            }
            const previous = revise_previous ? playmaker.previousSpec : null;
            // A fresh play must honour the coach's own words; a revision is described by the request.
            const wording = previous ? request : `${playmaker.coachText.slice(0, AI_PLAY_LIMITS.maxRequestChars)}\n${request}`.trim();
            const result = await createPlayDraft({
              apiKey: playmaker.apiKey,
              model: playmaker.model,
              request: wording.slice(0, AI_PLAY_LIMITS.maxRequestChars),
              previous,
              ...(attack_basket ? { attackBasket: attack_basket } : {}),
              ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
            });
            await playmaker.logUsage(result.usage, { kind: "play_draft", attempts: result.attempts, outcome: result.kind, conversation_id: conversationId });
            if (result.kind === "draft") return { draft: result.draft };
            if (result.kind === "clarify") return { clarify: result.question };
            return { error: { code: "PLAY_NOT_VALID", message: result.message, problems: result.problems } };
          } catch (e) {
            console.error("[ai] play draft failed", e instanceof Error ? e.message : e);
            return { error: { code: "AI_ERROR", message: friendlyAiError(e) } };
          }
        },
        // The model only needs the outcome, never the geometry.
        toModelOutput: ({ output }) => ({
          type: "json" as const,
          value: "draft" in output ? draftSummary(output.draft) : "clarify" in output ? { ask_the_coach: output.clarify } : { error: output.error.message },
        }),
      }),
    } : {}),
    propose_schedule_events: tool({
      description: `Stage one or more new schedule events (from text or an uploaded schedule) for the coach to review and confirm. Saves nothing by itself. Max ${AI_LIMITS.maxExtractedEvents} events.`,
      inputSchema: z.object({
        team_id: z.string().describe("Team id."),
        source: z.enum(["text", "image", "file"]),
        events: z.array(extractedEvent).min(1).max(AI_LIMITS.maxExtractedEvents),
      }),
      execute: ({ team_id, source, events }) =>
        guard(async () => {
          const { team } = await requireCoachTeam(db, team_id);
          const tz = safeTimeZone(team.timezone);
          const items = buildEventPreview(
            events,
            await existingEventsFor(
              db,
              team.id,
              events.map((e) => e.date),
            ),
          );
          const counts = previewCounts(items);
          const action_id = await stageAction(
            db,
            userId,
            conversationId,
            team.id,
            "schedule_create",
            {
              team: { id: team.id, name: team.name, timezone: tz },
              source,
              items,
            },
          );
          return {
            action_id,
            status: AWAITING,
            team: team.name,
            counts,
            summary: `Preview of ${counts.total} event(s) for ${team.name}: ${counts.ready} ready, ${counts.review} need review, ${counts.duplicate} already on the schedule.`,
          };
        }),
    }),
    propose_schedule_update: tool({
      description:
        "Stage an edit to one existing event (e.g. move Friday practice to 5 PM) for the coach to confirm. Call list_schedule first for event_id. starts_at/ends_at are full local 'YYYY-MM-DDTHH:mm'. Saves nothing by itself.",
      inputSchema: z.object({
        team_id: z.string(),
        event_id: z.string(),
        patch: TOOL_INPUTS.update_schedule_event.patch,
      }),
      execute: ({ team_id, event_id, patch }) =>
        guard(async () => {
          const { team } = await requireCoachTeam(db, team_id);
          const tz = safeTimeZone(team.timezone);
          const { data: ev } = await db
            .from("team_events")
            .select("id,title,event_type,starts_at,location,source")
            .eq("id", event_id)
            .eq("team_id", team.id)
            .maybeSingle();
          const event = ev as {
            id: string;
            title: string;
            event_type: string;
            starts_at: string;
            location: string | null;
            source: string;
          } | null;
          if (!event)
            throw new CoachSideError(
              "EVENT_NOT_FOUND",
              "That event isn't on this team's schedule. Call list_schedule first.",
            );
          if (event.source !== "coachside")
            throw new CoachSideError(
              "READ_ONLY_EVENT",
              "This event comes from a synced calendar and can only be changed there.",
            );
          let newStart: string | null = null;
          if (patch.starts_at) {
            const iso = parseEventDateTime(patch.starts_at, tz);
            if (!iso)
              throw new CoachSideError(
                "INVALID_DATE",
                `"${patch.starts_at}" isn't a valid date-time. Use YYYY-MM-DDTHH:mm.`,
              );
            newStart = toLocalLabel(iso, tz);
          }
          const before = {
            id: event.id,
            title: event.title,
            event_type: event.event_type,
            starts_label: toLocalLabel(event.starts_at, tz),
            location: event.location,
          };
          const action_id = await stageAction(
            db,
            userId,
            conversationId,
            team.id,
            "schedule_update",
            {
              team: { id: team.id, name: team.name, timezone: tz },
              event: before,
              patch,
              after: { starts_label: newStart },
            },
          );
          return {
            action_id,
            status: AWAITING,
            summary: `Edit to "${event.title}" (${before.starts_label}) staged for review.`,
          };
        }),
    }),
    propose_players: tool({
      description: `Stage players to add to a roster (typed list or uploaded roster) for the coach to review. Duplicates are flagged automatically. Saves nothing by itself. Max ${AI_LIMITS.maxExtractedPlayers}.`,
      inputSchema: z.object({
        team_id: z.string(),
        source: z.enum(["text", "image", "file"]),
        players: z.array(extractedPlayer).min(1).max(AI_LIMITS.maxExtractedPlayers),
      }),
      execute: ({ team_id, source, players }) =>
        guard(async () => {
          const roster = await getRoster(db, team_id);
          const items = buildRosterPreview(players, roster.players);
          const counts = previewCounts(items);
          const action_id = await stageAction(
            db,
            userId,
            conversationId,
            roster.team.id,
            "roster_add",
            {
              team: roster.team,
              source,
              items,
            },
          );
          return {
            action_id,
            status: AWAITING,
            team: roster.team.name,
            counts,
            summary: `Preview of ${counts.total} player(s) for ${roster.team.name}: ${counts.ready} ready, ${counts.review} need review, ${counts.duplicate} duplicates.`,
          };
        }),
    }),
    propose_player_update: tool({
      description:
        "Stage an edit to one player (jersey, name, position, active) for the coach to confirm. Call get_roster first. Saves nothing by itself.",
      inputSchema: z.object({
        team_id: z.string(),
        player_id: z.string(),
        patch: TOOL_INPUTS.update_player.patch,
      }),
      execute: ({ team_id, player_id, patch }) =>
        guard(async () => {
          const roster = await getRoster(db, team_id, true);
          const player = roster.players.find((p) => p.id === player_id);
          if (!player)
            throw new CoachSideError(
              "PLAYER_NOT_FOUND",
              "That player isn't on this roster. Call get_roster first.",
            );
          const action_id = await stageAction(
            db,
            userId,
            conversationId,
            roster.team.id,
            "player_update",
            { team: roster.team, player, patch },
          );
          return {
            action_id,
            status: AWAITING,
            summary: `Edit to #${player.jersey} ${player.name} staged for review.`,
          };
        }),
    }),
    propose_team: tool({
      description:
        "Stage creating a new team in the coach's program for the coach to confirm. Only when the coach clearly asks to create a team. Saves nothing by itself.",
      inputSchema: z.object(TOOL_INPUTS.create_team),
      execute: ({ name, season, level }) =>
        guard(async () => {
          const action_id = await stageAction(db, userId, conversationId, null, "team_create", {
            name: name.trim(),
            season: season?.trim() || null,
            level: level?.trim() || null,
          });
          return { action_id, status: AWAITING, summary: `New team "${name}" staged for review.` };
        }),
    }),
  };
}

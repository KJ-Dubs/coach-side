import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Game, GameEvent, Player } from "./types";
import { setResponseHeader } from "@tanstack/react-start/server";
import { publicSeasonProjection, type PublicSeasonGame, type SeasonSource } from "./publicStatSeason";

export type PublicGameReport = {
  game: Game;
  team: { name: string; season: string } | null;
  players: Player[];
  events: GameEvent[];
  includeSeasonStats?: boolean;
  includeScrimmages?: boolean;
};

/** Token-scoped public read of a shared final game; always live from the event ledger. */
export const getPublicGameReport = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(16).max(80) }).parse(d))
  .handler(async ({ data }): Promise<string | null> => {
    setResponseHeader("Cache-Control", "no-store");
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const sb = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data: r, error } = await sb.rpc("public_game_report_access" as never, { _token: data.token } as never);
    if (error) {
      console.error("public_game_report", error.message);
      return null;
    }
    return r ? JSON.stringify(r) : null;
  });

export const getPublicGameSeason = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(16).max(80) }).strict().parse(d))
  .handler(async ({ data }): Promise<PublicSeasonGame[] | null> => {
    setResponseHeader("Cache-Control", "no-store");
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const publicClient = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
      global: { fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      } },
    });
    const { data: verified, error: invalid } = await publicClient.rpc("public_game_report_access", { _token: data.token });
    if (invalid || !(verified as unknown as PublicGameReport | null)?.includeSeasonStats) return null;
    // Privileged retrieval itself checks active token, explicit consent, final game and team/season.
    // Its source RPC is not executable by anon/authenticated; only aggregate DTOs leave this handler.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("game_report_season_source", { _token: data.token });
    if (error || !raw) return null;
    const rows = publicSeasonProjection(raw as unknown as SeasonSource, { includeScrimmages: (verified as unknown as PublicGameReport).includeScrimmages === true });
    // Recheck after aggregation so revocation/disable during the read fails closed too.
    const { data: access, error: denied } = await supabaseAdmin.rpc("public_game_report_access", { _token: data.token });
    if (denied || !(access as unknown as PublicGameReport | null)?.includeSeasonStats) return null;
    return rows;
  });

import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Play, PlayFrame } from "./types";

export type FolderShareItem = {
  key: string;
  play: Pick<Play, "name" | "category" | "attack_basket" | "preferred_court_view">;
  frames: PlayFrame[];
};
export type PublicFolderBundle = { name: string; count: number; items: FolderShareItem[] };

export const manageFolderShare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    folderId: z.string().uuid(),
    action: z.enum(["get", "create", "revoke", "rotate"]),
    confirmCoaches: z.boolean().default(false),
  }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: token, error } = await context.supabase.rpc("manage_playbook_folder_share", {
      _folder: data.folderId, _action: data.action, _confirm_coaches: data.confirmCoaches,
    });
    if (error) throw new Error(error.message);
    return token as string | null;
  });

/** Only the token-scoped RPC can see private diagrams; never use a privileged client here. */
export const getPublicFolder = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({
    token: z.string().max(80), item: z.string().uuid().optional(), offset: z.number().int().min(0).max(1000000).default(0),
  }).parse(input))
  .handler(async ({ data }): Promise<PublicFolderBundle | null> => {
    setResponseHeader("Cache-Control", "no-store");
    if (!/^[a-f0-9]{64}$/.test(data.token)) return null;
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const sb = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      } },
    });
    const { data: result, error } = await sb.rpc("public_playbook_folder", {
      _token: data.token, _offset: data.offset, ...(data.item ? { _item: data.item } : {}),
    });
    if (error) {
      console.error("Folder share read failed", error.code);
      return null;
    }
    return result as PublicFolderBundle | null;
  });
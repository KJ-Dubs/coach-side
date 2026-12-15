/**
 * Saving an AI Playmaker draft as a NEW play, only when the coach confirms.
 * The play takes the draft's id, so a retry or double tap can never create a
 * second play, and a save that fails part-way removes only the record it just
 * created. The data calls are injected so the rule is unit-tested.
 */
import { indexToRow } from "@/lib/playIndex";
import type { PlayFrame } from "@/lib/types";
import type { AiPlayDraft } from "./compile";

export type SaveChoice = { name: string; teamId: string; folderId?: string | null; attackBasket: "left" | "right" };

export type SaveDeps = {
  playExists: (id: string) => Promise<boolean>;
  createPlay: (input: {
    id: string;
    team_id: string;
    name: string;
    category: string;
    attack_basket: "left" | "right";
    team_ids: string[];
  } & ReturnType<typeof indexToRow>) => Promise<unknown>;
  saveFrames: (playId: string, frames: PlayFrame[]) => Promise<void>;
  deletePlay: (id: string) => Promise<void>;
  addToFolder: (playId: string, teamId: string, folderId: string) => Promise<void>;
};

export type SaveResult = { playId: string; created: boolean; folderWarning: string | null };

const isDuplicate = (e: unknown) => /duplicate key|23505|already exists/i.test(e instanceof Error ? e.message : String(e ?? ""));

export function draftFrame(draft: AiPlayDraft): PlayFrame {
  return { id: `${draft.id}-f0`, play_id: draft.id, idx: 0, tokens: draft.frame.tokens, actions: draft.frame.actions, note: draft.frame.note };
}

export async function saveDraftAsPlay(draft: AiPlayDraft, choice: SaveChoice, deps: SaveDeps): Promise<SaveResult> {
  const name = choice.name.trim().slice(0, 80);
  if (!name) throw new Error("Give the play a name.");
  if (!choice.teamId) throw new Error("Choose a team for this play.");

  // Already saved (an earlier tap or a retry): never create it again.
  if (await deps.playExists(draft.id)) return { playId: draft.id, created: false, folderWarning: null };

  try {
    await deps.createPlay({
      id: draft.id,
      team_id: choice.teamId,
      name,
      category: draft.category,
      attack_basket: choice.attackBasket,
      team_ids: [choice.teamId],
      ...indexToRow(draft.index),
    });
  } catch (e) {
    if (isDuplicate(e)) return { playId: draft.id, created: false, folderWarning: null };
    // Created but not fully set up (e.g. the team assignment failed): remove only this new record.
    if (await deps.playExists(draft.id).catch(() => false)) await deps.deletePlay(draft.id).catch(() => undefined);
    throw new Error("The play couldn't be saved. Nothing was added to your playbook. Try again.");
  }

  try {
    await deps.saveFrames(draft.id, [draftFrame(draft)]);
  } catch {
    await deps.deletePlay(draft.id).catch(() => undefined);
    throw new Error("The play couldn't be saved. Nothing was added to your playbook. Try again.");
  }

  let folderWarning: string | null = null;
  if (choice.folderId) {
    try {
      await deps.addToFolder(draft.id, choice.teamId, choice.folderId);
    } catch {
      folderWarning = "The play was saved, but it couldn't be added to that folder. You can add it from the Playbook.";
    }
  }
  return { playId: draft.id, created: true, folderWarning };
}

/** The same draft with the defender markers (and their movement) left off, for a coach who wants offense only. */
export function withoutDefense(draft: AiPlayDraft): AiPlayDraft {
  const defenders = new Set(draft.frame.tokens.filter((t) => t.team === "defense").map((t) => t.id));
  if (!defenders.size) return draft;
  return {
    ...draft,
    frame: {
      ...draft.frame,
      tokens: draft.frame.tokens.filter((t) => !defenders.has(t.id)),
      actions: draft.frame.actions.filter((a) => !a.actor || !defenders.has(a.actor)),
    },
  };
}

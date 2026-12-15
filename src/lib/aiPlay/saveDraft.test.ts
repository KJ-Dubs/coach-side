import { describe, expect, it, vi } from "vitest";
import { compilePlaySpec } from "./compile";
import { FIVE_OUT_HORNS_CORNER_3 } from "./fixtures.test-helper";
import { draftFrame, saveDraftAsPlay, type SaveDeps } from "./saveDraft";

const compiled = compilePlaySpec(FIVE_OUT_HORNS_CORNER_3, { id: "11111111-1111-4111-8111-111111111111" });
if (!compiled.ok) throw new Error("fixture");
const draft = compiled.draft;
const choice = { name: " Horns Kick ", teamId: "team-a", folderId: "folder-1", attackBasket: "left" as const };

function world(over: Partial<SaveDeps> = {}) {
  const plays = new Set<string>();
  const frames = new Map<string, unknown[]>();
  const deps: SaveDeps = {
    playExists: vi.fn(async (id) => plays.has(id)),
    createPlay: vi.fn(async (input) => {
      if (plays.has(input.id)) throw new Error('duplicate key value violates unique constraint "plays_pkey"');
      plays.add(input.id);
    }),
    saveFrames: vi.fn(async (id, f) => void frames.set(id, f)),
    deletePlay: vi.fn(async (id) => void plays.delete(id)),
    addToFolder: vi.fn(async () => undefined),
    ...over,
  };
  return { deps, plays, frames };
}

describe("saving an AI draft as a new play", () => {
  it("creates one play with the draft's id, index answers, frame and folder only on confirm", async () => {
    const w = world();
    const r = await saveDraftAsPlay(draft, choice, w.deps);
    expect(r).toEqual({ playId: draft.id, created: true, folderWarning: null });
    expect(w.deps.createPlay).toHaveBeenCalledWith(
      expect.objectContaining({
        id: draft.id,
        name: "Horns Kick",
        team_id: "team-a",
        team_ids: ["team-a"],
        category: "Offense",
        attack_basket: "left",
        concepts: expect.arrayContaining(["5 Out"]),
        outcomes: ["3-point look"],
        outcome: "3-point look",
      }),
    );
    expect(w.frames.get(draft.id)).toEqual([draftFrame(draft)]);
    expect(w.deps.addToFolder).toHaveBeenCalledWith(draft.id, "team-a", "folder-1");
  });
  it("never creates a second play on a retry or double tap", async () => {
    const w = world();
    await saveDraftAsPlay(draft, choice, w.deps);
    const again = await saveDraftAsPlay(draft, choice, w.deps);
    expect(again.created).toBe(false);
    expect(w.deps.createPlay).toHaveBeenCalledTimes(1);
    expect(w.deps.saveFrames).toHaveBeenCalledTimes(1);
    // Two saves racing: the loser sees a duplicate key and leaves the winner's play alone.
    const race = world({ playExists: vi.fn(async () => false), createPlay: vi.fn(async () => { throw new Error("duplicate key value (23505)"); }) });
    expect((await saveDraftAsPlay(draft, choice, race.deps)).created).toBe(false);
    expect(race.deps.deletePlay).not.toHaveBeenCalled();
  });
  it("rolls back only the new record when the frames cannot be saved", async () => {
    const w = world({ saveFrames: vi.fn(async () => { throw new Error("network"); }) });
    w.plays.add("someone-elses-play");
    await expect(saveDraftAsPlay(draft, choice, w.deps)).rejects.toThrow(/Nothing was added/);
    expect(w.deps.deletePlay).toHaveBeenCalledTimes(1);
    expect(w.deps.deletePlay).toHaveBeenCalledWith(draft.id);
    expect([...w.plays]).toEqual(["someone-elses-play"]);
  });
  it("rolls back a play whose set-up failed after the row was created", async () => {
    const w = world();
    w.deps.createPlay = vi.fn(async (input) => {
      w.plays.add(input.id);
      throw new Error("team assignment failed");
    });
    await expect(saveDraftAsPlay(draft, choice, w.deps)).rejects.toThrow(/Nothing was added/);
    expect(w.plays.has(draft.id)).toBe(false);
    expect(w.deps.saveFrames).not.toHaveBeenCalled();
  });
  it("keeps the play when only the folder step fails, and requires a name and team", async () => {
    const w = world({ addToFolder: vi.fn(async () => { throw new Error("rls"); }) });
    const r = await saveDraftAsPlay(draft, choice, w.deps);
    expect(r.created).toBe(true);
    expect(r.folderWarning).toMatch(/couldn't be added to that folder/);
    expect(w.plays.has(draft.id)).toBe(true);
    await expect(saveDraftAsPlay(draft, { ...choice, name: "  " }, world().deps)).rejects.toThrow(/name/);
    await expect(saveDraftAsPlay(draft, { ...choice, teamId: "" }, world().deps)).rejects.toThrow(/team/);
  });
});

describe("offense-only view of a draft", () => {
  it("drops the defender markers and their movement and leaves the offense untouched", async () => {
    const { withoutDefense } = await import("./saveDraft");
    const { engineIssues } = await import("./compile");
    expect(draft.frame.tokens.some((t) => t.team === "defense")).toBe(true);
    const bare = withoutDefense(draft);
    expect(bare.frame.tokens.map((t) => t.id)).toEqual(["o1", "o2", "o3", "o4", "o5"]);
    expect(bare.frame.actions.every((a) => a.actor?.startsWith("o"))).toBe(true);
    expect(bare.frame.actions).toEqual(draft.frame.actions.filter((a) => a.actor?.startsWith("o")));
    expect(engineIssues(draftFrame(bare), 5, true)).toEqual([]);
    expect(withoutDefense(bare)).toBe(bare);
  });
});

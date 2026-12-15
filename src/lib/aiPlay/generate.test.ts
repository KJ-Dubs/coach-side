import { describe, expect, it, vi } from "vitest";
import { BLOB_VS_23, FIVE_OUT_HORNS_CORNER_3, SPAIN_SLIP_LEFT_WING, SPAIN_UNUSED_SCREEN, STAGGER_WING_3, move, shot } from "./fixtures.test-helper";
import { InvalidPlayObjectError, generatePlayDraft, playmakerInstructions, playSpecModelSchema, requestConstraints, requiredTerms, tidySpec, type ModelCall } from "./generate";
import { retrieveTerms } from "./glossary";
import { AI_PLAY_LIMITS, type PlaySpec } from "./spec";

const PROMPT = "I want a 5 out offense set that executes a corner 3 point shot by utilizing horns action";
const ids = () => {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
};
const answers = (...objects: unknown[]): ModelCall & { calls: { instructions: string; prompt: string }[] } => {
  const calls: { instructions: string; prompt: string }[] = [];
  const fn = (async (input) => {
    calls.push(input);
    const next = objects[Math.min(calls.length - 1, objects.length - 1)];
    if (next instanceof Error) throw next;
    return { object: next, usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 } };
  }) as ModelCall & { calls: typeof calls };
  fn.calls = calls;
  return fn;
};
const wingInstead: PlaySpec = {
  ...structuredClone(FIVE_OUT_HORNS_CORNER_3),
  phases: [...structuredClone(FIVE_OUT_HORNS_CORNER_3.phases.slice(0, 3)), { cue: "Shoot", actions: [shot("1")] }],
  intended_shot: "wing3",
  terms: ["five_out", "horns_action"],
};

describe("AI Playmaker generation loop", () => {
  it("requires the coach's own terms and gives the model only the matching glossary entries", async () => {
    expect(requiredTerms(PROMPT)).toEqual(["five_out", "corner_3", "horns_action"]);
    const model = answers(FIVE_OUT_HORNS_CORNER_3);
    const r = await generatePlayDraft({ request: PROMPT, newId: ids(), callModel: model });
    expect(r.kind).toBe("draft");
    expect(r.attempts).toBe(1);
    const sent = model.calls[0]!.instructions;
    expect(sent).toMatch(/\[horns_action\]/);
    expect(sent).toMatch(/\[five_out\]/);
    expect(sent).not.toMatch(/\[floppy\]/);
    expect(sent).not.toMatch(/\[press_break\]/);
    expect(model.calls[0]!.prompt).toContain(PROMPT);
  });

  it("feeds the checker's real messages back and accepts the corrected play", async () => {
    const model = answers(wingInstead, FIVE_OUT_HORNS_CORNER_3);
    const r = await generatePlayDraft({ request: PROMPT, newId: ids(), callModel: model });
    expect(r.kind).toBe("draft");
    expect(r.attempts).toBe(2);
    expect(model.calls[1]!.prompt).toMatch(/asked for a Corner 3 shot/);
    expect(model.calls[1]!.prompt).toContain('"intended_shot":"wing3"');
    if (r.kind === "draft") expect(r.draft.shot?.zone).toBe("corner3");
    expect(r.usage.totalTokens).toBe(300);
  });

  it("stops after the attempt limit with an explanation and no draft", async () => {
    const model = answers(wingInstead);
    const r = await generatePlayDraft({ request: PROMPT, newId: ids(), callModel: model });
    expect(r.kind).toBe("error");
    expect(model.calls).toHaveLength(AI_PLAY_LIMITS.maxAttempts);
    if (r.kind === "error") {
      expect(r.problems.length).toBeGreaterThan(0);
      expect(r.message).toMatch(/couldn't turn that into a play/);
    }
  });

  it("retries an unreadable answer but lets provider failures surface", async () => {
    const model = answers(new InvalidPlayObjectError("bad"), BLOB_VS_23);
    const r = await generatePlayDraft({ request: "box BLOB vs 2-3 zone for a corner 3", newId: ids(), callModel: model });
    expect(r.kind).toBe("draft");
    expect(r.attempts).toBe(2);
    await expect(
      generatePlayDraft({ request: PROMPT, newId: ids(), callModel: answers(new Error("401")) }),
    ).rejects.toThrow("401");
  });

  it("rejects malformed structure with the schema's message", async () => {
    const broken = { ...structuredClone(STAGGER_WING_3), start: STAGGER_WING_3.start.slice(0, 4) };
    const model = answers(broken, STAGGER_WING_3);
    const r = await generatePlayDraft({ request: "stagger for a wing three", newId: ids(), callModel: model });
    expect(r.kind).toBe("draft");
    expect(model.calls[1]!.prompt).toMatch(/start: /);
  });

  it("asks one clarifying question only when the model says it cannot draw the request", async () => {
    const ask = { ...structuredClone(STAGGER_WING_3), status: "clarify", clarification: "Which action should the play use?" };
    const r = await generatePlayDraft({ request: "make something", newId: ids(), callModel: answers(ask) });
    expect(r).toMatchObject({ kind: "clarify", question: "Which action should the play use?", attempts: 1 });
  });

  it("revises a draft from the previous description and lets a newly named shot replace the old one", async () => {
    const revised: PlaySpec = { ...wingInstead, terms: ["five_out", "horns_action", "corner_3"] };
    const model = answers(revised);
    const r = await generatePlayDraft({
      request: "make it a wing 3 for player 1 instead",
      previous: FIVE_OUT_HORNS_CORNER_3,
      newId: ids(),
      callModel: model,
    });
    expect(model.calls[0]!.prompt).toContain("Current draft (JSON)");
    expect(model.calls[0]!.prompt).toContain('"name":"5-Out Horns Kick"');
    expect(r.kind).toBe("draft");
    if (r.kind === "draft") {
      expect(r.draft.shot?.zone).toBe("wing3");
      expect(r.draft.terms.map((t) => t.id)).not.toContain("corner_3");
      expect(r.draft.id).not.toBe("");
    }
  });

  it("gives every draft a new id, bounds the request and trims long wording", async () => {
    const newId = ids();
    const a = await generatePlayDraft({ request: PROMPT, newId, callModel: answers(FIVE_OUT_HORNS_CORNER_3) });
    const b = await generatePlayDraft({ request: PROMPT, newId, callModel: answers(FIVE_OUT_HORNS_CORNER_3) });
    if (a.kind !== "draft" || b.kind !== "draft") throw new Error("expected drafts");
    expect(a.draft.id).not.toBe(b.draft.id);
    const model = answers(STAGGER_WING_3);
    await generatePlayDraft({ request: `stagger ${"x".repeat(5000)}`, newId, callModel: model });
    expect(model.calls[0]!.prompt.length).toBeLessThan(AI_PLAY_LIMITS.maxRequestChars + 100);
    const long = structuredClone(STAGGER_WING_3);
    long.name = "N".repeat(200);
    long.phases[0]!.cue = "c".repeat(500);
    long.phases[0]!.actions[0] = move("cut", "3", "right_corner");
    const tidy = tidySpec({ ...long, terms: ["stagger", "not_a_term"] }) as PlaySpec;
    expect(tidy.name).toHaveLength(60);
    expect(tidy.phases[0]!.cue).toHaveLength(AI_PLAY_LIMITS.maxCueChars);
    expect(tidy.terms).toEqual(["stagger"]);
  });

  it("keeps the instructions bounded", () => {
    const text = playmakerInstructions(retrieveTerms(PROMPT));
    expect(text.length).toBeLessThan(14000);
    expect(text).toMatch(/Never start in a different alignment/);
    expect(vi.isMockFunction(text)).toBe(false);
  });
});

describe("screen intent and the coach's named side and shooter", () => {
  const KORY = "Make a Spain action play on the left wing for a slip layup for the 5";
  it("reads who shoots and where the action is run only from unambiguous wording", () => {
    expect(requestConstraints(KORY)).toEqual({ shooter: "5", spot: "left_wing" });
    expect(requiredTerms(KORY)).toEqual(expect.arrayContaining(["spain_pnr", "slip", "layup"]));
    expect(requestConstraints(PROMPT)).toEqual({});
    expect(requestConstraints("pick and roll for a 3")).toEqual({});
    expect(requestConstraints("horns for the 3")).toEqual({});
    expect(requestConstraints("4 out 1 in post up for the 5 man on the right block")).toEqual({ shooter: "5", spot: "right_block" });
    expect(requestConstraints("stagger for a wing three for the 2 on the left side")).toEqual({ shooter: "2", side: "left" });
    expect(requestConstraints("layup for player 3")).toEqual({ shooter: "3" });
    expect(requestConstraints("a 2 on 1 fast break")).toEqual({});
  });
  it("asks the model for a screen kind on every action and teaches the difference", () => {
    const shape = playSpecModelSchema.shape.phases.element.shape.actions.element.shape;
    expect(Object.keys(shape)).toContain("screen_kind");
    const text = playmakerInstructions(retrieveTerms(KORY));
    expect(text).toMatch(/on_ball = ball screen/);
    expect(text).toMatch(/A handler who only passes or shoots is NOT using a ball screen/);
    expect(text).toMatch(/slip = the screener only SHOWS/);
    expect(text).toMatch(/A pass is not a dribble/);
    expect(text).toMatch(/\[spain_pnr\]/);
    expect(text).toMatch(/\[slip\]/);
  });
  it("sends the unused ball screen back with the reason and accepts the real Spain slip", async () => {
    const model = answers(SPAIN_UNUSED_SCREEN, SPAIN_SLIP_LEFT_WING);
    const r = await generatePlayDraft({ request: KORY, newId: ids(), callModel: model });
    expect(r.kind).toBe("draft");
    expect(r.attempts).toBe(2);
    expect(model.calls[1]!.prompt).toMatch(/never dribbles off it/);
    expect(model.calls[1]!.prompt).toMatch(/Spain needs BOTH parts/);
    if (r.kind === "draft") expect(r.draft.shot).toMatchObject({ zone: "rim", player: "5" });
  });
  it("never shows the unusable play: three tries, then an explanation", async () => {
    const model = answers(SPAIN_UNUSED_SCREEN);
    const r = await generatePlayDraft({ request: KORY, newId: ids(), callModel: model });
    expect(r.kind).toBe("error");
    expect(r.attempts).toBe(AI_PLAY_LIMITS.maxAttempts);
  });
  it("rejects the right play run from the top when the coach said left wing", async () => {
    const fromTop = structuredClone(SPAIN_SLIP_LEFT_WING);
    fromTop.start[0]!.spot = "top";
    fromTop.start[4]!.spot = "left_wing";
    const model = answers(fromTop, SPAIN_SLIP_LEFT_WING);
    const r = await generatePlayDraft({ request: KORY, newId: ids(), callModel: model });
    expect(r.attempts).toBe(2);
    expect(model.calls[1]!.prompt).toMatch(/asked for the action at left_wing/);
  });
});

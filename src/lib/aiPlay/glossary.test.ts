import { describe, expect, it } from "vitest";
import { CONCEPTS, DEFENSES, OUTCOMES, PRIMARY_ACTIONS, TIME_PRESSURE } from "@/lib/playIndex";
import { PLAY_CATEGORIES } from "@/lib/types";
import { GLOSSARY, glossaryTerm, matchTerms, normalizePhrase, retrieveTerms, searchGlossary, termBrief } from "./glossary";
import { LANDMARK_IDS } from "./landmarks";

const ids = (text: string) => matchTerms(text).map((t) => t.id);

describe("basketball glossary", () => {
  it("has unique ids, real definitions and only known landmarks and index values", () => {
    expect(new Set(GLOSSARY.map((t) => t.id)).size).toBe(GLOSSARY.length);
    for (const t of GLOSSARY) {
      expect(t.definition.length, t.id).toBeGreaterThan(20);
      for (const s of [...(t.spots ?? []), ...Object.values(t.start ?? {})]) expect(LANDMARK_IDS, t.id).toContain(s);
      for (const r of t.related ?? []) expect(glossaryTerm(r), `${t.id} -> ${r}`).toBeDefined();
      for (const c of t.index?.concepts ?? []) expect(CONCEPTS, t.id).toContain(c);
      for (const d of t.index?.defenses ?? []) expect(DEFENSES, t.id).toContain(d);
      for (const o of t.index?.outcomes ?? []) expect(OUTCOMES, t.id).toContain(o);
      for (const a of t.index?.primary_actions ?? []) expect(PRIMARY_ACTIONS, t.id).toContain(a);
      if (t.index?.time_pressure) expect(TIME_PRESSURE).toContain(t.index.time_pressure);
      if (t.index?.category) expect(PLAY_CATEGORIES).toContain(t.index.category);
      if (t.start) expect(new Set(Object.values(t.start)).size, t.id).toBe(5);
    }
  });
  it("covers the terms coaches asked for", () => {
    for (const id of [
      "five_out", "four_out_1_in", "three_out_2_in", "horns", "horns_action", "box", "stack", "diamond", "zipper", "ucla",
      "floppy", "flex", "motion", "pick_and_roll", "pick_and_pop", "dho", "ghost", "slip", "short_roll", "flare", "down_screen",
      "back_screen", "cross_screen", "stagger", "elevator", "spain_pnr", "iverson", "backdoor", "basket_cut", "give_and_go",
      "drive_and_kick", "skip_pass", "swing", "relocation", "weak_side", "strong_side", "corner_3", "wing_3", "top_3", "deep_3",
      "low_post", "high_post", "elbow", "slot", "dunker_spot", "man_to_man", "zone_2_3", "zone_3_2", "zone_1_3_1", "blob", "slob",
      "press_break_1_2_2", "press_break_1_2_1_1", "ato", "quick_hitter", "primary_read", "secondary_read",
    ])
      expect(glossaryTerm(id), id).toBeDefined();
  });
  it("normalizes case, hyphens and number words", () => {
    expect(normalizePhrase("Five-Out & 2–3 Zone!")).toBe("5 out and 2 3 zone");
  });
  it("reads the acceptance prompt as 5-out spacing, horns ACTION and a corner three", () => {
    expect(ids("I want a 5 out offense set that executes a corner 3 point shot by utilizing horns action")).toEqual([
      "five_out",
      "corner_3",
      "horns_action",
    ]);
  });
  it("matches aliases, abbreviations and coach phrasing", () => {
    expect(ids("five out")).toEqual(["five_out"]);
    expect(ids("Run a PnR")).toEqual(["pick_and_roll"]);
    expect(ids("DHO into a flare")).toEqual(["dho", "flare"]);
    expect(ids("BLOB vs a 2-3 zone")).toEqual(["blob", "zone_2_3"]);
    expect(ids("sideline out of bounds stagger for a wing three")).toEqual(["slob", "stagger", "wing_3"]);
    expect(ids("two high elbows")).toEqual(["horns"]);
    expect(ids("4-out 1-in pin down")).toEqual(["four_out_1_in", "down_screen"]);
    expect(ids("break the 1-2-1-1 press")).toContain("press_break_1_2_1_1");
    expect(ids("Spain pick and roll")).toEqual(["spain_pnr"]);
    expect(ids("horns")).toEqual(["horns"]);
    expect(ids("what is for lunch")).toEqual([]);
  });
  it("retrieves a small, relevant context instead of the whole glossary", () => {
    const got = retrieveTerms("5 out set with horns action for a corner 3").map((t) => t.id);
    expect(got.slice(0, 3)).toEqual(["five_out", "horns_action", "corner_3"]);
    expect(got).toEqual(expect.arrayContaining(["horns", "pick_and_roll", "drive_and_kick"]));
    expect(got.length).toBeLessThanOrEqual(14);
    expect(got.length).toBeLessThan(GLOSSARY.length / 3);
    expect(termBrief(glossaryTerm("horns_action")!)).toMatch(/elbows/);
  });
  it("is searchable by name, alias, definition and category", () => {
    expect(searchGlossary("pnr").map((t) => t.id)).toContain("pick_and_roll");
    expect(searchGlossary("elbows").map((t) => t.id)).toEqual(expect.arrayContaining(["horns", "elbow"]));
    expect(searchGlossary("", "defense").every((t) => t.category === "defense")).toBe(true);
    expect(searchGlossary("zzzz")).toEqual([]);
  });
});

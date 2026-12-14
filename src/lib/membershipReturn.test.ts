import { describe, expect, it } from "vitest";
import { resolveMembershipReturn } from "./membershipReturn";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const ATTEMPT = "33333333-3333-4333-8333-333333333333";

describe("membership checkout return targeting", () => {
  it("waits for teams instead of consuming a Team B return before the list loads", () => {
    expect(resolveMembershipReturn({ checkout: "complete", team: B, attempt: ATTEMPT }, [], null)).toEqual({ kind: "waiting" });
  });

  it("switches to the explicit Team B before restoration", () => {
    expect(resolveMembershipReturn({ checkout: "complete", team: B }, [{ id: A }, { id: B }], A)).toEqual({ kind: "switch", teamId: B });
  });

  it("restores only after Team B is selected and keeps its attempt provenance", () => {
    expect(resolveMembershipReturn({ checkout: "complete", team: B, attempt: ATTEMPT }, [{ id: A }, { id: B }], B)).toEqual({
      kind: "ready",
      state: "checkout",
      teamId: B,
      attemptId: ATTEMPT,
    });
  });

  it("does not restore Team A from a checkout return with no explicit target", () => {
    expect(resolveMembershipReturn({ checkout: "complete", attempt: ATTEMPT }, [{ id: A }], A)).toEqual({ kind: "waiting" });
  });

  it("ignores a return for a team the coach cannot access", () => {
    expect(resolveMembershipReturn({ checkout: "complete", team: B }, [{ id: A }], A)).toEqual({ kind: "waiting" });
  });
});

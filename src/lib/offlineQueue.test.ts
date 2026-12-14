import { describe, expect, it } from "vitest";
import { queueResultAction } from "./offline";

describe("offline queue lifecycle conflicts", () => {
  it("removes acknowledged operations", () => {
    expect(queueResultAction({ status: "applied", revision: 2 })).toBe("applied");
  });

  it("quarantines stale or rejected operations instead of resurrecting a game", () => {
    expect(queueResultAction({ status: "conflict", revision: 3 })).toBe("quarantine");
    expect(queueResultAction({ status: "rejected" })).toBe("quarantine");
  });

  it("retries an unknown provider result without discarding local work", () => {
    expect(queueResultAction(null)).toBe("retry");
    expect(queueResultAction({})).toBe("retry");
  });
});

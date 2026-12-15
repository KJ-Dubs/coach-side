import { APICallError } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/coachside/service";
import {
  DEFAULT_AI_MODEL,
  aiProviderOptions,
  friendlyAiError,
  readAiConfig,
  readAssistantEnabled,
  resolveAiModel,
} from "./config.server";

const dbReturning = (data: unknown, error: unknown = null) =>
  ({ rpc: async () => ({ data, error }) }) as unknown as Db;

describe("CoachSide AI launch switch fails closed", () => {
  it("is on only when the switch is explicitly true", async () => {
    expect(await readAssistantEnabled(dbReturning(true))).toBe(true);
  });

  it("is off when the switch is false", async () => {
    expect(await readAssistantEnabled(dbReturning(false))).toBe(false);
  });

  it("is off when no setting exists yet", async () => {
    expect(await readAssistantEnabled(dbReturning(null))).toBe(false);
  });

  it("is off when the setting cannot be read", async () => {
    expect(await readAssistantEnabled(dbReturning(null, { message: "boom" }))).toBe(false);
  });
});

describe("CoachSide AI model selection", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("defaults to the current model when no override is set", () => {
    vi.stubEnv("OPENAI_MODEL", "");
    expect(DEFAULT_AI_MODEL).toBe("gpt-6.1-terra");
    expect(readAiConfig().model).toBe("gpt-6.1-terra");
  });

  it("replaces a retired override so it cannot keep the assistant broken", () => {
    for (const retired of ["gpt-5-mini", "gpt-5-mini-2025-08-07", " GPT-5-Mini "]) {
      vi.stubEnv("OPENAI_MODEL", retired);
      expect(readAiConfig().model).toBe("gpt-6.1-terra");
    }
  });

  it("keeps any other explicit override unchanged", () => {
    expect(resolveAiModel("gpt-6-luna")).toBe("gpt-6-luna");
    expect(resolveAiModel("gpt-6.2-sol")).toBe("gpt-6.2-sol");
    expect(resolveAiModel("gpt-4.1-mini")).toBe("gpt-4.1-mini");
    vi.stubEnv("OPENAI_MODEL", "gpt-6-luna");
    expect(readAiConfig().model).toBe("gpt-6-luna");
  });
});

describe("CoachSide AI provider options", () => {
  const reasoning = {
    openai: { store: false, reasoningEffort: "low", include: ["reasoning.encrypted_content"] },
  };

  it("sends low reasoning effort and stateless encrypted reasoning to GPT-6 models", () => {
    for (const model of ["gpt-6.1-terra", "gpt-6-luna", "gpt-6.2-sol", "gpt-5.1", "o4-mini"]) {
      expect(aiProviderOptions(model)).toEqual(reasoning);
    }
  });

  it("stays stateless without reasoning options for non-reasoning models", () => {
    for (const model of ["gpt-4.1-mini", "gpt-4o", "gpt-5-chat-latest"]) {
      expect(aiProviderOptions(model)).toEqual({ openai: { store: false } });
    }
  });
});

describe("CoachSide AI provider errors", () => {
  const apiError = (statusCode: number, message: string) =>
    new APICallError({
      message,
      url: "https://api.openai.com/v1/responses",
      requestBodyValues: {},
      statusCode,
    });
  const setup = "CoachSide AI is temporarily unavailable while setup is completed.";

  it("reads a retired or missing model as a setup problem", () => {
    expect(friendlyAiError(apiError(404, "The model `gpt-5-mini` does not exist"))).toBe(setup);
    expect(
      friendlyAiError(apiError(400, "The model `gpt-5-mini` has been deprecated and shut down")),
    ).toBe(setup);
  });

  it("reads key, credit and quota problems as setup problems", () => {
    expect(friendlyAiError(apiError(401, "Incorrect API key provided"))).toBe(setup);
    expect(friendlyAiError(apiError(429, "You exceeded your current quota"))).toBe(setup);
  });

  it("keeps rate limits and ordinary bad requests distinct from setup problems", () => {
    expect(friendlyAiError(apiError(429, "Rate limit reached"))).toMatch(/busy/);
    expect(friendlyAiError(apiError(400, "Invalid image"))).toMatch(/couldn't process/);
  });
});

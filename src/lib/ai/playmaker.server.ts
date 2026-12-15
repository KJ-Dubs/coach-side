/**
 * AI Playmaker model call. Server-only: the one place a play description is
 * requested from the assistant's configured model. Generation, validation
 * and the bounded correction loop live in src/lib/aiPlay (pure).
 */
import { generateText, NoObjectGeneratedError, Output } from "ai";
import { InvalidPlayObjectError, generatePlayDraft, playSpecModelSchema, type ModelCall, type PlayDraftResult } from "@/lib/aiPlay/generate";
import { AI_PLAY_LIMITS, type PlaySpec } from "@/lib/aiPlay/spec";
import { aiProviderOptions, createAiModel } from "./config.server";

export function playModelCall(apiKey: string, model: string, abortSignal?: AbortSignal): ModelCall {
  return async ({ instructions, prompt }) => {
    try {
      const result = await generateText({
        model: createAiModel(apiKey, model),
        instructions,
        prompt,
        output: Output.object({ schema: playSpecModelSchema, name: "coachside_play" }),
        maxOutputTokens: AI_PLAY_LIMITS.maxOutputTokens,
        providerOptions: aiProviderOptions(model),
        maxRetries: 1,
        ...(abortSignal ? { abortSignal } : {}),
      });
      return { object: result.output, usage: result.totalUsage };
    } catch (e) {
      if (NoObjectGeneratedError.isInstance(e)) throw new InvalidPlayObjectError(e.message);
      throw e;
    }
  };
}

export function createPlayDraft(opts: {
  apiKey: string;
  model: string;
  request: string;
  previous?: PlaySpec | null;
  attackBasket?: "left" | "right";
  abortSignal?: AbortSignal;
}): Promise<PlayDraftResult> {
  return generatePlayDraft({
    request: opts.request,
    previous: opts.previous ?? null,
    ...(opts.attackBasket ? { attackBasket: opts.attackBasket } : {}),
    newId: () => crypto.randomUUID(),
    callModel: playModelCall(opts.apiKey, opts.model, opts.abortSignal),
  });
}

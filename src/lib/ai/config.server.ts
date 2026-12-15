/**
 * CoachSide AI Assistant server configuration — the ONE place the provider,
 * model and request options live. Server-only: never import from components.
 */
import { createOpenAI } from "@ai-sdk/openai";
import { APICallError } from "ai";
import type { Db } from "@/lib/coachside/service";

/** Cost-conscious multimodal model with image/PDF input and tool calling. Override with OPENAI_MODEL. */
export const DEFAULT_AI_MODEL = "gpt-6.1-terra";

/**
 * Model IDs OpenAI has shut down, mapped to the replacement OpenAI lists for
 * them. A stale OPENAI_MODEL override must never keep the assistant broken.
 */
export const RETIRED_AI_MODELS: Readonly<Record<string, string>> = {
  "gpt-5-mini": "gpt-6.1-terra",
  "gpt-5-mini-2025-08-07": "gpt-6.1-terra",
};

/** The model to call: the default when unset, the replacement when retired, else the override as given. */
export function resolveAiModel(requested: string | null | undefined): string {
  const model = requested?.trim();
  if (!model) return DEFAULT_AI_MODEL;
  return RETIRED_AI_MODELS[model.toLowerCase()] ?? model;
}

export function readAiConfig() {
  const apiKey = process.env["OPENAI_API_KEY"]?.trim() || null;
  const model = resolveAiModel(process.env["OPENAI_MODEL"]);
  return { apiKey, model, configured: !!apiKey };
}

/** GPT-5 and later (including GPT-6) and o-series accept reasoning options; chat-tuned variants do not. */
export const isReasoningModel = (model: string) => {
  if (/^o\d/i.test(model)) return true;
  const major = /^gpt-(\d+)/i.exec(model)?.[1];
  return major !== undefined && Number(major) >= 5 && !/^gpt-\d+(\.\d+)?-chat/i.test(model);
};

/** Build the OpenAI Responses model for one request. */
export function createAiModel(apiKey: string, model: string) {
  const openai = createOpenAI({ apiKey });
  return openai.responses(model);
}

/** Provider options for every assistant call (stateless: nothing stored at OpenAI). */
export function aiProviderOptions(model: string) {
  return {
    openai: isReasoningModel(model)
      ? {
          store: false,
          reasoningEffort: "low" as const,
          include: ["reasoning.encrypted_content" as const],
        }
      : { store: false },
  };
}

/**
 * Global on/off switch (Launch QA). Fails closed: no row, an error or anything
 * but an explicit true means off. Coaches cannot read the settings row
 * directly; a narrow database function exposes only the flag.
 */
export async function readAssistantEnabled(db: Db): Promise<boolean> {
  const { data, error } = await db.rpc("ai_assistant_enabled");
  if (error) return false;
  return data === true;
}

const SETUP_MESSAGE = "CoachSide AI is temporarily unavailable while setup is completed.";

/**
 * Plain-language message for any provider failure. Never includes keys, stack
 * traces or configuration details: setup problems (key, model, provider
 * account or credits) all read as "temporarily unavailable" to coaches.
 */
export function friendlyAiError(error: unknown): string {
  if (error instanceof Error && error.name === "AbortError") return "Stopped.";
  const status = APICallError.isInstance(error) ? error.statusCode : undefined;
  const text = error instanceof Error ? error.message : String(error ?? "");
  if (status === 401 || status === 402 || status === 404) return SETUP_MESSAGE;
  if (status === 403) return "The AI service refused this request.";
  if (status === 429 && /quota|billing|credit/i.test(text)) return SETUP_MESSAGE;
  if (status === 429) return "CoachSide AI is busy right now. Wait a minute and try again.";
  if (status === 400 && /verif/i.test(text)) return SETUP_MESSAGE;
  // A retired or unknown model is a setup problem, not something the coach can rephrase away.
  if (
    status === 400 &&
    /model/i.test(text) &&
    /deprecat|retired|shut ?down|not exist|not found|no longer|not supported/i.test(text)
  )
    return SETUP_MESSAGE;
  if (status === 400)
    return "CoachSide AI couldn't process that request. Try rephrasing, or use a smaller or clearer image.";
  if (status && status >= 500) return "The AI service had a problem. Try again in a moment.";
  if (/timeout|timed out|fetch failed|network/i.test(text))
    return "Couldn't reach the AI service. Check your connection and try again.";
  return "CoachSide AI couldn't finish that. Try again.";
}

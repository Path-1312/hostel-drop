/**
 * Pick the model with env vars (LLM_PROVIDER, LLM_MODEL, *_API_KEY):
 *   anthropic  ANTHROPIC_API_KEY   default model claude-sonnet-5-5
 *   openai     OPENAI_API_KEY      default model gpt-5-mini
 *   gemini     GEMINI_API_KEY      default model gemini-2.5-flash (OpenAI-compatible endpoint)
 *   offline    no key: rule-based planner, same tools, same MCP calls
 * If the chosen provider has no key, Drop Buddy falls back to offline.
 */
import { AnthropicProvider } from "./anthropic";
import { OpenAICompatProvider } from "./openai";
import { OfflineProvider } from "./offline";
import type { LlmProvider } from "./types";

export function makeProvider(): LlmProvider {
  const p = (process.env.LLM_PROVIDER || "anthropic").toLowerCase();
  const model = process.env.LLM_MODEL;
  if (p === "anthropic" && process.env.ANTHROPIC_API_KEY) {
    return new AnthropicProvider(process.env.ANTHROPIC_API_KEY, model || "claude-sonnet-5-5");
  }
  if (p === "openai" && process.env.OPENAI_API_KEY) {
    return new OpenAICompatProvider(
      "openai",
      process.env.OPENAI_API_KEY,
      model || "gpt-5-mini",
      process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    );
  }
  if (p === "gemini" && process.env.GEMINI_API_KEY) {
    return new OpenAICompatProvider(
      "gemini",
      process.env.GEMINI_API_KEY,
      model || "gemini-2.5-flash",
      process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai",
    );
  }
  return new OfflineProvider();
}

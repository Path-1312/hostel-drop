/**
 * OpenAI-compatible Chat Completions (plain fetch). Covers:
 *   - OpenAI GPT        base https://api.openai.com/v1
 *   - Google Gemini     base https://generativelanguage.googleapis.com/v1beta/openai
 *   - anything else that speaks the same API (Groq, OpenRouter, a local server)
 */
import { LlmError, type LlmProvider, type ToolDef, type Turn, type ToolResultMsg } from "./types";

export class OpenAICompatProvider implements LlmProvider {
  private messages: any[] = [];

  constructor(
    readonly name: string,
    private apiKey: string,
    private model: string,
    private baseUrl: string,
  ) {}

  addUser(text: string) {
    this.messages.push({ role: "user", content: text });
  }

  addToolResults(results: ToolResultMsg[]) {
    for (const r of results) {
      this.messages.push({ role: "tool", tool_call_id: r.id, content: r.content });
    }
  }

  async next(system: string, tools: ToolDef[]): Promise<Turn> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: "system", content: system }, ...this.messages],
        tools: tools.map((t) => ({
          type: "function",
          function: { name: t.name, description: t.description, parameters: t.parameters },
        })),
        tool_choice: "auto",
      }),
    });
    const text = await res.text();
    if (!res.ok) throw new LlmError(`${this.name} API ${res.status}: ${text.slice(0, 300)}`);
    const msg = JSON.parse(text).choices?.[0]?.message ?? {};
    const toolCalls: any[] = msg.tool_calls ?? [];
    this.messages.push({
      role: "assistant",
      content: msg.content ?? null,
      ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
    });
    return {
      text: (typeof msg.content === "string" ? msg.content : "").trim(),
      calls: toolCalls.map((c, i) => {
        let args: Record<string, any> = {};
        try {
          args = c.function?.arguments ? JSON.parse(c.function.arguments) : {};
        } catch {
          args = {};
        }
        return { id: c.id ?? `call_${i}`, name: c.function?.name, args };
      }),
    };
  }
}

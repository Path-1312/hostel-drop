/** Claude via the Messages API (plain fetch, no SDK). */
import { LlmError, type LlmProvider, type ToolDef, type Turn, type ToolResultMsg } from "./types";

export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";
  private messages: any[] = [];

  constructor(
    private apiKey: string,
    private model: string,
    private baseUrl = process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com",
  ) {}

  addUser(text: string) {
    this.messages.push({ role: "user", content: text });
  }

  addToolResults(results: ToolResultMsg[]) {
    this.messages.push({
      role: "user",
      content: results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.content })),
    });
  }

  async next(system: string, tools: ToolDef[]): Promise<Turn> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/v1/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1024,
        system,
        tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
        messages: this.messages,
      }),
    });
    const text = await res.text();
    if (!res.ok) throw new LlmError(`Claude API ${res.status}: ${text.slice(0, 300)}`);
    const j = JSON.parse(text);
    const content: any[] = j.content ?? [];
    this.messages.push({ role: "assistant", content });
    return {
      text: content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(),
      calls: content
        .filter((b) => b.type === "tool_use")
        .map((b) => ({ id: b.id, name: b.name, args: b.input ?? {} })),
    };
  }
}

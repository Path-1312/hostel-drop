/** The Drop Buddy loop: model -> tools -> model, streaming events to the UI. */
import { onTrace, type TraceEntry } from "../swiggy/mcp";
import { SwiggyAuthError } from "../swiggy/oauth";
import { makeProvider } from "../llm";
import { LlmError } from "../llm/types";
import { getSession } from "./session";
import { systemPrompt } from "./prompt";
import { TOOL_DEFS, runTool, type BuddyEvent } from "./tools";

export type StreamEvent =
  | BuddyEvent
  | { type: "meta"; provider: string; sessionId: string }
  | { type: "trace"; entry: TraceEntry }
  | { type: "agent_tool"; name: string; args: Record<string, unknown> }
  | { type: "text"; text: string }
  | { type: "error"; message: string; needsLogin?: boolean }
  | { type: "done" };

const MAX_STEPS = 8;

export async function runBuddy(
  sessionId: string,
  userText: string,
  emit: (e: StreamEvent) => void,
): Promise<void> {
  const session = getSession(sessionId, makeProvider);
  emit({ type: "meta", provider: session.provider.name, sessionId });
  const stopTrace = onTrace((entry) => emit({ type: "trace", entry }));

  try {
    session.provider.addUser(userText);
    for (let step = 0; step < MAX_STEPS; step++) {
      const turn = await session.provider.next(systemPrompt(session.slotId), TOOL_DEFS);
      if (turn.text) emit({ type: "text", text: turn.text });
      if (!turn.calls.length) break;

      const results = [];
      for (const call of turn.calls) {
        emit({ type: "agent_tool", name: call.name, args: call.args });
        let out: unknown;
        try {
          out = await runTool(call.name, call.args, { session, emit });
        } catch (e) {
          if (e instanceof SwiggyAuthError) throw e;
          out = { error: e instanceof Error ? e.message : String(e) };
        }
        results.push({ id: call.id, name: call.name, content: JSON.stringify(out) });
      }
      session.provider.addToolResults(results);
      if (step === MAX_STEPS - 1) emit({ type: "text", text: "That took too many steps. Try asking a bit more simply?" });
    }
  } catch (e) {
    // a half-finished turn (tool call without result) would break the next request
    session.provider = makeProvider();
    if (e instanceof SwiggyAuthError) {
      emit({ type: "error", message: "Swiggy sign-in needed. Open /dev and tap Connect Swiggy.", needsLogin: true });
    } else if (e instanceof LlmError) {
      emit({ type: "error", message: e.message });
    } else {
      emit({ type: "error", message: e instanceof Error ? e.message : String(e) });
    }
  } finally {
    stopTrace();
    emit({ type: "done" });
  }
}

/** The Drop Buddy loop: model -> tools -> model, streaming events to the UI. */
import { onTrace, traceEvent, type TraceEntry } from "../swiggy/mcp";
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

/** What Drop Buddy decided, in words, for the rail next to the phone. */
function agentSummary(name: string, a: Record<string, any>): string {
  switch (name) {
    case "find_dishes":
      return `Search "${a.query}"${a.maxPrice ? ` under ₹${a.maxPrice} a dish` : ""}${a.vegOnly ? ", veg only" : ""}, only kitchens that make the slot`;
    case "show_options":
      return `Show ${(a.optionIds ?? []).length} dishes that fit budget + slot`;
    case "add_to_drop":
      return `Add the chosen dish${a.quantity > 1 ? ` ×${a.quantity}` : ""} to the Swiggy cart`;
    case "find_and_apply_best_coupon":
      return "Find a coupon that really lowers the bill";
    case "view_cart":
      return "Check the cart";
    case "clear_cart":
      return "Empty the cart (start over)";
    case "get_slot_info":
      return "Read the Drop's fill and cut-off";
    case "get_budget":
      return "Read the student's food budget";
  }
  return name;
}

export async function runBuddy(
  sessionId: string,
  userText: string,
  emit: (e: StreamEvent) => void,
): Promise<void> {
  const session = getSession(sessionId, makeProvider);
  emit({ type: "meta", provider: session.provider.name, sessionId });
  const stopTrace = onTrace((entry) => entry.kind === "mcp" && emit({ type: "trace", entry }));
  traceEvent("agent", "Drop Buddy", `Student asked: "${userText.slice(0, 80)}"`, { model: session.provider.name === "offline" ? "offline planner (no LLM key)" : session.provider.name });

  try {
    session.provider.addUser(userText);
    for (let step = 0; step < MAX_STEPS; step++) {
      const turn = await session.provider.next(systemPrompt(session.slotId), TOOL_DEFS);
      if (turn.text) emit({ type: "text", text: turn.text });
      if (!turn.calls.length) break;

      const results = [];
      for (const call of turn.calls) {
        emit({ type: "agent_tool", name: call.name, args: call.args });
        traceEvent("agent", call.name, agentSummary(call.name, call.args), call.args);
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

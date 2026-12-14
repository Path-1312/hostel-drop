"use client";

import TracePanel, { type TraceRow } from "./TracePanel";
import { usePoll } from "./usePoll";
import type { TraceEntry } from "@/lib/swiggy/mcp";

/** Side-panel MCP trace for screens other than Drop Buddy (laptop width only). */
export default function TraceDock() {
  const { data } = usePoll<{ trace: TraceEntry[] }>("/api/mcp/call", 1500);
  // newest first, so the call that just happened is at the top while recording
  const rows: TraceRow[] = (data?.trace ?? []).map((e) => ({ ...e, kind: "mcp" as const })).reverse();
  return (
    <aside className="trace-panel dock">
      <TracePanel rows={rows} />
    </aside>
  );
}

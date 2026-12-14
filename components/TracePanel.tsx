"use client";

import { useState } from "react";
import type { TraceEntry } from "@/lib/swiggy/mcp";

export type AgentStep = { kind: "agent"; name: string; args: Record<string, unknown>; at: number };
export type TraceRow = (TraceEntry & { kind: "mcp" }) | AgentStep;

function argText(a: Record<string, unknown>) {
  const s = JSON.stringify(a);
  return s.length > 140 ? `${s.slice(0, 137)}...` : s;
}

const SOURCE_LABEL: Record<string, string> = {
  live: "live",
  fixture: "fixture",
  simulated: "sim cart",
  blocked: "blocked",
};

/** Judge-facing log: which real Swiggy MCP tools ran, with what, and how long. */
export default function TracePanel({
  rows,
  provider,
  onClose,
}: {
  rows: TraceRow[];
  provider?: string;
  onClose?: () => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const mcpCount = rows.filter((r) => r.kind === "mcp").length;
  return (
    <div className="trace">
      <div className="row between" style={{ marginBottom: 8 }}>
        <h3>Swiggy MCP trace</h3>
        <div className="row" style={{ gap: 8 }}>
          <span className="muted small">
            {mcpCount} MCP call{mcpCount === 1 ? "" : "s"}
            {provider ? ` · model: ${provider === "offline" ? "offline planner" : provider}` : ""}
          </span>
          {onClose && (
            <button className="btn ghost small-btn trace-close" onClick={onClose} aria-label="Close MCP trace">
              ✕
            </button>
          )}
        </div>
      </div>
      <ul>
        {rows.map((r, i) =>
          r.kind === "agent" ? (
            <li key={`a${i}`} className="trace-agent">
              ▸ Drop Buddy → <b>{r.name}</b> <span className="muted">{argText(r.args)}</span>
            </li>
          ) : (
            <li key={`m${r.id}`} onClick={() => setOpen(open === r.id ? null : r.id)} style={{ cursor: "pointer" }}>
              <span className={`pill ${r.ok ? "ok" : "err"}`}>{r.ok ? "ok" : "err"}</span>{" "}
              <span className="trace-mcp">food/{r.tool}</span> · {r.ms} ms{" "}
              {r.source !== "live" && <span className={`pill ${r.source === "simulated" ? "sim" : "fix"}`}>{SOURCE_LABEL[r.source]}</span>}
              <div className="muted" style={{ marginTop: 2 }}>{open === r.id ? JSON.stringify(r.args, null, 2) : argText(r.args)}</div>
              {r.error && <div style={{ color: "var(--red)" }}>{r.error}</div>}
            </li>
          ),
        )}
        {rows.length === 0 && <li className="muted">Ask Drop Buddy something. Every Swiggy call shows up here.</li>}
      </ul>
    </div>
  );
}

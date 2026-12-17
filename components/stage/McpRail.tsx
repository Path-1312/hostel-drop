"use client";

import { useEffect, useRef, useState } from "react";
import type { TraceEntry } from "@/lib/swiggy/mcp";

type TraceResp = { epoch: number; demoMode: boolean; sim: boolean; mcpHost: string; entries: TraceEntry[] };

const KIND_LABEL = { mcp: "Swiggy MCP", agent: "Drop Buddy AI", pilot: "Pilot logic" } as const;

function sourceChip(e: TraceEntry, host: string, sim: boolean) {
  if (e.kind !== "mcp") return null;
  if (e.source === "blocked") return <span className="src blocked">blocked</span>;
  if (e.source === "fixture") return <span className="src replay">recorded</span>;
  if (e.source === "simulated") return <span className="src sim">demo cart</span>;
  if (sim) return <span className="src sim">simulated</span>;
  if (!/swiggy\.com$/.test(host)) return <span className="src mock">dev mock</span>;
  return <span className="src">live</span>;
}

/**
 * "Under the hood": every real Swiggy MCP call the phone makes, as it happens, plus Drop
 * Buddy's decisions and the pilot's own (simulated) steps in other colours. Click a row
 * for its arguments.
 */
export default function McpRail() {
  const [rows, setRows] = useState<TraceEntry[]>([]);
  const [host, setHost] = useState("mcp.swiggy.com");
  const [demo, setDemo] = useState(false);
  const [sim, setSim] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const last = useRef(0);
  const epoch = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    async function tick() {
      try {
        const r = await fetch(`/api/trace?since=${last.current}`, { cache: "no-store" });
        const j = (await r.json()) as TraceResp;
        if (!alive) return;
        setHost(j.mcpHost);
        setDemo(j.demoMode);
        setSim(!!j.sim);
        if (j.epoch !== epoch.current) {
          epoch.current = j.epoch;
          last.current = 0;
          setRows([]);
          if (j.entries.length === 0) return;
        }
        if (j.entries.length) {
          last.current = j.entries[j.entries.length - 1].id;
          setRows((prev) => [...prev, ...j.entries.filter((e) => !prev.some((p) => p.id === e.id))].slice(-150));
          const ids = new Set(j.entries.map((e) => e.id));
          setFresh(ids);
          setTimeout(() => alive && setFresh(new Set()), 1800);
        }
      } catch {
        /* server restarting */
      }
    }
    tick();
    const t = setInterval(tick, 700);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [rows.length]);

  const mcp = rows.filter((r) => r.kind === "mcp" && r.source !== "blocked");
  const tools = new Set(mcp.map((r) => r.tool));

  return (
    <aside className="rail" aria-label="Under the hood: Swiggy MCP calls">
      <div className="rail-head">
        <h3>
          <span className="live-dot" /> Under the hood
        </h3>
        <p>
          {sim ? (
            <>Every Swiggy Food MCP call this phone makes, on a local simulator of Swiggy&apos;s documented Food MCP (same tools, arguments and responses; invented restaurants).</>
          ) : (
            <>
              Every call this phone makes to Swiggy&apos;s Food MCP server ({host}/food)
              {demo ? ", replayed from real recordings" : ""}.
            </>
          )}
        </p>
        <div className="rail-legend">
          <span>
            <i style={{ background: "var(--mcp)" }} /> Swiggy MCP tool
          </span>
          <span>
            <i style={{ background: "var(--agent)" }} /> Drop Buddy AI
          </span>
          <span>
            <i style={{ background: "var(--pilot)" }} /> Pilot logic (simulated)
          </span>
        </div>
      </div>
      <div className="rail-list" ref={listRef}>
        {rows.length === 0 && <div className="rail-empty">Use the app on the phone. Swiggy MCP calls appear here as they happen.</div>}
        {rows.map((r) => (
          <div
            key={r.id}
            className={`rail-row ${r.kind} ${!r.ok && r.kind === "mcp" ? "err" : ""} ${fresh.has(r.id) ? "fresh" : ""}`}
            onClick={() => setOpen(open === r.id ? null : r.id)}
          >
            <div className="rr-top">
              <span className="rr-kind">{KIND_LABEL[r.kind ?? "mcp"]}</span>
              <span className="rr-tool">{r.tool}</span>
              {sourceChip(r, host, sim)}
              <span className="rr-meta">{r.kind === "mcp" && r.source !== "blocked" ? `${r.ms} ms` : ""}</span>
            </div>
            {r.summary && <div className="rr-sum">{r.summary}</div>}
            {open === r.id && Object.keys(r.args ?? {}).length > 0 && (
              <div className="rr-args">{JSON.stringify(r.args, null, 2)}</div>
            )}
          </div>
        ))}
      </div>
      <div className="rail-foot">
        <span>
          <b>{mcp.length}</b> MCP calls · <b>{tools.size}</b> tools
        </span>
        <span>
          {[...tools].slice(-3).join(" · ")}
        </span>
      </div>
    </aside>
  );
}

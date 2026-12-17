"use client";

import { useCallback, useEffect, useState } from "react";

type Status = {
  signedIn: boolean;
  expiresAt: string | null;
  redirectUri: string;
  demoMode: boolean;
  recordFixtures: boolean;
  allowRealOrder: boolean;
  tokenWorks?: boolean;
  tokenError?: string;
};
type Trace = {
  id: number;
  tool: string;
  args: Record<string, unknown>;
  ms: number;
  ok: boolean;
  error?: string;
  source: string;
  fixtureMatch?: string;
};
type Address = { id: string; addressLine: string; addressTag?: string; addressCategory?: string };

const SLOT_MAX_MINUTES = 45; // brief section 6: slot eligibility

function shortArgs(a: Record<string, unknown>) {
  const s = Object.entries(a)
    .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join(", ");
  return s.length > 60 ? `${s.slice(0, 57)}...` : s;
}

export default function DevPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [tools, setTools] = useState<string[] | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState("");
  const [query, setQuery] = useState("thali");
  const [result, setResult] = useState<any>(null);
  const [lastTool, setLastTool] = useState("");
  const [busy, setBusy] = useState(false);
  const [trace, setTrace] = useState<Trace[]>([]);
  const [showRaw, setShowRaw] = useState(false);

  const refreshStatus = useCallback(async () => {
    setStatus(await (await fetch("/api/auth/status?check=1")).json());
  }, []);
  const refreshTrace = useCallback(async () => {
    const j = await (await fetch("/api/mcp/call")).json();
    setTrace(j.trace ?? []);
  }, []);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("auth") === "ok") setBanner("Signed in to Swiggy.");
    if (p.get("auth") === "error") setBanner(`Sign-in failed: ${p.get("msg")}`);
    if (p.get("auth")) window.history.replaceState(null, "", "/dev");
    refreshStatus();
    refreshTrace();
  }, [refreshStatus, refreshTrace]);

  async function call(tool: string, args: Record<string, unknown> = {}) {
    setBusy(true);
    setLastTool(tool);
    try {
      const r = await fetch("/api/mcp/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool, args }),
      });
      const j = await r.json();
      if (j.needsLogin) setBanner("Swiggy sign-in needed (or expired). Tap Connect Swiggy.");
      setResult(j);
      if (tool === "get_addresses" && j.ok) {
        const list: Address[] = j.data?.addresses ?? [];
        setAddresses(list);
        const def = j.data?.resolution?.defaultAddressId || list[0]?.id || "";
        if (def) setAddressId(def);
      }
      return j;
    } finally {
      setBusy(false);
      refreshTrace();
    }
  }

  async function loadTools() {
    setBusy(true);
    try {
      const j = await (await fetch("/api/mcp/tools?server=food")).json();
      if (j.needsLogin) setBanner("Swiggy sign-in needed. Tap Connect Swiggy.");
      setTools(j.ok ? j.tools.map((t: { name: string }) => t.name) : null);
      if (!j.ok) setResult(j);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    refreshStatus();
  }

  const restaurants: any[] = result?.data?.restaurants ?? [];
  const dishes: any[] = result?.data?.items ?? result?.data?.dishes ?? [];

  return (
    <main className="page">
      <div className="row between">
        <h1>Hostel Drop · MCP setup</h1>
        <a className="small" href="/buddy">Drop Buddy →</a>
        {status?.demoMode && <span className="pill fix">DEMO MODE</span>}
      </div>
      <p className="muted">
        Step 1 check: sign in to Swiggy, list Food tools, and record real responses to fixtures/.
      </p>

      {banner && (
        <div className="card" style={{ borderColor: "var(--orange)" }}>
          <p className="small">{banner}</p>
        </div>
      )}

      {/* 1. Connection */}
      <section className="card">
        <div className="row between">
          <h2>1 · Swiggy account</h2>
          {status && (
            <span className={`pill ${status.demoMode || (status.signedIn && status.tokenWorks !== false) ? "ok" : "err"}`}>
              {status.demoMode
                ? "fixtures"
                : !status.signedIn
                  ? "not connected"
                  : status.tokenWorks === false
                    ? "signed in · MCP rejects token"
                    : "connected · MCP works"}
            </span>
          )}
        </div>
        {status && (
          <p className="muted small" style={{ marginTop: 6 }}>
            Redirect URI: {status.redirectUri}
            <br />
            Recording fixtures: {status.recordFixtures ? "on" : "off"} · Real orders:{" "}
            {status.allowRealOrder ? "ALLOWED" : "blocked (dry run)"}
            {status.expiresAt && (
              <>
                <br />
                Token expires {new Date(status.expiresAt).toLocaleString()}
              </>
            )}
            {status.tokenError && (
              <>
                <br />
                <b style={{ color: "#c0392b" }}>MCP check: {status.tokenError}</b>
              </>
            )}
          </p>
        )}
        <div className="row" style={{ marginTop: 10 }}>
          <a className="btn" href="/api/auth/login">
            {status?.signedIn ? "Reconnect Swiggy" : "Connect Swiggy"}
          </a>
          {status?.signedIn && (
            <button className="btn ghost" onClick={signOut}>
              Sign out
            </button>
          )}
        </div>
      </section>

      {/* 2. Tools */}
      <section className="card">
        <div className="row between">
          <h2>2 · Food tools</h2>
          <button className="btn secondary" onClick={loadTools} disabled={busy}>
            tools/list
          </button>
        </div>
        {tools && (
          <p className="muted small" style={{ marginTop: 8 }}>
            {tools.length} tools: {tools.join(", ")}
          </p>
        )}
      </section>

      {/* 3. Address */}
      <section className="card">
        <div className="row between">
          <h2>3 · Hostel address</h2>
          <button className="btn secondary" onClick={() => call("get_addresses")} disabled={busy}>
            get_addresses
          </button>
        </div>
        {addresses.length > 0 && (
          <select
            style={{ marginTop: 10 }}
            value={addressId}
            onChange={(e) => setAddressId(e.target.value)}
          >
            {addresses.map((a) => (
              <option key={a.id} value={a.id}>
                {(a.addressTag || a.addressCategory || "Address") + " · " + a.addressLine.slice(0, 50)}
              </option>
            ))}
          </select>
        )}
        <p className="muted small" style={{ marginTop: 6 }}>
          Save the hostel address on the Swiggy account first (Swiggy app → Addresses).
        </p>
      </section>

      {/* 4. Search */}
      <section className="card">
        <h2>4 · Search near the hostel</h2>
        <input
          style={{ marginTop: 10 }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="thali, biryani, paneer roll..."
        />
        <div className="row" style={{ marginTop: 10, flexWrap: "wrap" }}>
          <button
            className="btn"
            disabled={busy || !addressId || !query}
            onClick={() => call("search_restaurants", { query, addressId })}
          >
            search_restaurants
          </button>
          <button
            className="btn secondary"
            disabled={busy || !addressId || !query}
            onClick={() => call("search_menu", { query, addressId })}
          >
            search_menu
          </button>
        </div>
        {!addressId && <p className="muted small" style={{ marginTop: 6 }}>Load addresses first.</p>}
      </section>

      {/* Result */}
      {result && (
        <section className="card">
          <div className="row between">
            <h3>
              {lastTool}{" "}
              <span className={`pill ${result.ok ? "ok" : "err"}`}>
                {result.ok ? "ok" : "error"}
              </span>{" "}
              {result.source === "fixture" && (
                <span className="pill fix">fixture · {result.fixtureMatch}</span>
              )}
            </h3>
            <span className="muted small">{result.ms ?? 0} ms</span>
          </div>
          {result.error && (
            <p className="small" style={{ color: "var(--red)", marginTop: 6 }}>
              {result.error}
            </p>
          )}

          {restaurants.length > 0 && (
            <ul style={{ margin: "10px 0 0", padding: 0, listStyle: "none" }}>
              {restaurants.slice(0, 15).map((r, i) => {
                const eta = r.deliveryTimeMinutes as number | undefined;
                const fits = typeof eta === "number" && eta <= SLOT_MAX_MINUTES;
                return (
                  <li key={r.id ?? i} className="row between" style={{ padding: "6px 0" }}>
                    <span className="small">
                      <b>{r.name}</b> · {(r.cuisines ?? []).slice(0, 2).join(", ")}
                      {r.costForTwo ? ` · ${r.costForTwo}` : ""}
                    </span>
                    <span className={`pill ${fits ? "ok" : "err"}`}>
                      {eta ?? "?"} min
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {restaurants.length === 0 && dishes.length > 0 && (
            <ul style={{ margin: "10px 0 0", padding: 0, listStyle: "none" }}>
              {dishes.slice(0, 15).map((d, i) => (
                <li key={d.menu_item_id ?? d.id ?? i} className="small" style={{ padding: "5px 0" }}>
                  <b>{d.name}</b> · Rs {d.price ?? "?"} · {d.restaurant_name ?? d.restaurantName ?? ""}
                  {d.isVeg ? " · veg" : ""}
                </li>
              ))}
            </ul>
          )}

          <button
            className="btn ghost"
            style={{ marginTop: 10 }}
            onClick={() => setShowRaw((v) => !v)}
          >
            {showRaw ? "Hide" : "Show"} raw JSON
          </button>
          {showRaw && (
            <pre className="json" style={{ marginTop: 8 }}>
              {JSON.stringify(result.data ?? result, null, 2)}
            </pre>
          )}
        </section>
      )}

      {/* Trace preview (becomes the MCP trace panel in Step 2) */}
      <section className="card trace">
        <div className="row between">
          <h3>MCP trace</h3>
          <button
            className="btn ghost"
            onClick={async () => {
              await fetch("/api/mcp/call", { method: "DELETE" });
              refreshTrace();
            }}
          >
            Clear
          </button>
        </div>
        <ul style={{ marginTop: 6 }}>
          {[...trace].reverse().map((t) => (
            <li key={t.id}>
              <span className={`pill ${t.ok ? "ok" : "err"}`}>{t.ok ? "ok" : "err"}</span>{" "}
              <b>{t.tool}</b> <span className="muted">({shortArgs(t.args)})</span> · {t.ms} ms
              {t.source !== "live" && <span className="muted"> · {t.source}</span>}
              {t.error && <div style={{ color: "var(--red)" }}>{t.error}</div>}
            </li>
          ))}
          {trace.length === 0 && <li className="muted">No calls yet.</li>}
        </ul>
      </section>
    </main>
  );
}

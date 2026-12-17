/**
 * Minimal MCP client for Swiggy's servers.
 *
 * Swiggy runs Streamable HTTP in *stateless JSON mode*: plain JSON-RPC 2.0 over POST,
 * no Mcp-Session-Id, no SSE, Bearer token on every request
 * (mcp.swiggy.com/builders/docs/reference/protocol). That is simple enough to speak
 * directly with fetch, which keeps the app dependency-free and lets every call be
 * timed and logged for the MCP trace panel.
 *
 * Modes:
 *   DEMO_MODE=1        every tools/call is answered from fixtures/ (no network)
 *   RECORD_FIXTURES=1  every live tools/call is also saved to fixtures/
 *
 * Safety: tools that spend money or change bookings are blocked unless
 * ALLOW_REAL_ORDER=1, and are NEVER retried automatically (a retry can duplicate an order).
 */
import { config, type SwiggyServer } from "../config";
import { getAccessToken, refreshTokens, SwiggyAuthError } from "./oauth";
import { loadFixture, saveFixture, recordedQueries, type FixtureMatch } from "./fixtures";
import { DEMO_CART_TOOLS, handleDemoCart } from "./demoCart";
import { describeCall } from "./describe";

export const UNSAFE_TOOLS = new Set([
  "place_food_order",
  "confirm_order",
  "book_table",
  "delete_address",
]);

const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_INFO = { name: "hostel-drop-prototype", version: "0.1.0" };

export class McpError extends Error {
  constructor(
    message: string,
    public readonly code?: number,
  ) {
    super(message);
    this.name = "McpError";
  }
}

export interface ToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface ToolCallResult {
  ok: boolean;
  /** Parsed payload: structuredContent.data (or the envelope itself if no data key) */
  data: any;
  message?: string;
  error?: string;
  /** Human-readable text block, meant for the LLM, never parsed as JSON */
  summary?: string;
  raw: unknown;
  ms: number;
  source: "live" | "fixture" | "simulated";
  fixtureMatch?: FixtureMatch;
}

export interface TraceEntry {
  id: number;
  at: string;
  /** mcp = a real Swiggy MCP call; agent = a Drop Buddy decision; pilot = Hostel Drop's own (simulated) logic */
  kind: "mcp" | "agent" | "pilot";
  server: SwiggyServer;
  tool: string;
  args: Record<string, unknown>;
  ms: number;
  ok: boolean;
  error?: string;
  source: "live" | "fixture" | "simulated" | "blocked" | "agent" | "pilot";
  fixtureMatch?: FixtureMatch;
  /** one plain-English line for the rail */
  summary?: string;
}

// ---------- trace (feeds the MCP trace panel) ----------

type TraceListener = (e: TraceEntry) => void;
// Kept on globalThis: Next.js dev bundles each route separately, and the trace
// panel must see calls made from every route.
const g = globalThis as unknown as {
  __hdTrace?: { entries: TraceEntry[]; nextId: number; listeners: Set<TraceListener>; epoch: number };
};
g.__hdTrace ??= { entries: [], nextId: 0, listeners: new Set(), epoch: 1 };
g.__hdTrace.epoch ??= 1;
const trace = g.__hdTrace.entries;
const listeners = g.__hdTrace.listeners;

function pushTrace(e: Omit<TraceEntry, "id" | "at" | "kind"> & { kind?: TraceEntry["kind"] }): TraceEntry {
  const entry: TraceEntry = { id: ++g.__hdTrace!.nextId, at: new Date().toISOString(), kind: "mcp", ...e };
  trace.push(entry);
  if (trace.length > 200) trace.shift();
  for (const l of listeners) l(entry);
  return entry;
}

export const getTrace = () => [...trace];
export const clearTrace = () => {
  trace.length = 0;
  g.__hdTrace!.epoch++;
};
export const traceEpoch = () => g.__hdTrace!.epoch;

/** Log a Drop Buddy decision or a Hostel Drop pilot step next to the MCP calls. */
export function traceEvent(kind: "agent" | "pilot", title: string, summary: string, args: Record<string, unknown> = {}) {
  return pushTrace({ kind, server: "food", tool: title, args, ms: 0, ok: true, source: kind, summary });
}
export function onTrace(l: TraceListener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// ---------- JSON-RPC transport ----------

let rpcId = 0;
const negotiated = new Map<SwiggyServer, string>();
const initializing = new Map<SwiggyServer, Promise<void>>();

function parseBody(text: string, contentType: string | null): any {
  if (contentType?.includes("text/event-stream")) {
    // defensive: take the last data: line that parses as a JSON-RPC response
    const lines = text.split(/\r?\n/).filter((l) => l.startsWith("data:"));
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const j = JSON.parse(lines[i].slice(5).trim());
        if (j && (j.result !== undefined || j.error)) return j;
      } catch {
        /* keep looking */
      }
    }
    throw new McpError("Could not read event-stream response");
  }
  return text ? JSON.parse(text) : null;
}

async function rpc(
  server: SwiggyServer,
  method: string,
  params: unknown,
  opts: { allowAuthRetry: boolean; notification?: boolean },
): Promise<any> {
  const token = await getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    Authorization: `Bearer ${token}`,
  };
  const version = negotiated.get(server);
  if (version) headers["MCP-Protocol-Version"] = version;

  const body = opts.notification
    ? { jsonrpc: "2.0", method, params }
    : { jsonrpc: "2.0", id: ++rpcId, method, params };

  const res = await fetch(`${config.mcpBase}/${server}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (res.status === 401 && opts.allowAuthRetry) {
    await refreshTokens(); // docs: on 401 refresh first, re-authorize only if that fails
    return rpc(server, method, params, { ...opts, allowAuthRetry: false });
  }
  if (res.status === 401) {
    // keep Swiggy's own reason: "sign in again" isn't always the fix
    let why = "";
    try {
      const j = JSON.parse(await res.text());
      why = String(j?.error?.message ?? j?.error_description ?? j?.message ?? "");
    } catch {
      /* not JSON */
    }
    throw new SwiggyAuthError(`Swiggy rejected the token (401)${why ? `: ${why.slice(0, 200)}` : ". Sign in again."}`);
  }
  if (res.status === 419) throw new SwiggyAuthError("Swiggy session revoked. Sign in again.");
  if (opts.notification || res.status === 202) return null;

  const text = await res.text();
  let json: any;
  try {
    json = parseBody(text, res.headers.get("content-type"));
  } catch {
    throw new McpError(`HTTP ${res.status} from ${server}: ${text.slice(0, 200)}`);
  }
  if (json?.error) {
    const { code, message } = json.error as { code?: number; message?: string };
    if (code === -32001 && opts.allowAuthRetry) {
      await refreshTokens();
      return rpc(server, method, params, { ...opts, allowAuthRetry: false });
    }
    if (code === -32001) throw new SwiggyAuthError(message || "Auth failed");
    throw new McpError(message || `JSON-RPC error ${code}`, code);
  }
  if (!res.ok) throw new McpError(`HTTP ${res.status} from ${server}`);
  return json?.result;
}

async function ensureInitialized(server: SwiggyServer): Promise<void> {
  if (negotiated.has(server)) return;
  let p = initializing.get(server);
  if (!p) {
    p = (async () => {
      const result = await rpc(
        server,
        "initialize",
        { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO },
        { allowAuthRetry: true },
      );
      negotiated.set(server, result?.protocolVersion || PROTOCOL_VERSION);
      await rpc(server, "notifications/initialized", {}, {
        allowAuthRetry: true,
        notification: true,
      });
    })().finally(() => initializing.delete(server));
    initializing.set(server, p);
  }
  return p;
}

/** For tests: forget negotiated sessions. */
export function resetMcpClient() {
  negotiated.clear();
  initializing.clear();
}

// ---------- result parsing ----------

export function parseToolResult(raw: any): Omit<ToolCallResult, "ms" | "source" | "raw"> {
  const textBlock: string | undefined = Array.isArray(raw?.content)
    ? raw.content.find((c: any) => c?.type === "text")?.text
    : undefined;

  let envelope: any = raw?.structuredContent;
  if (envelope == null && textBlock) {
    try {
      envelope = JSON.parse(textBlock);
    } catch {
      envelope = null;
    }
  }

  const failed =
    raw?.isError === true || (envelope && typeof envelope === "object" && envelope.success === false);
  const errorMsg = failed
    ? envelope?.error?.message || envelope?.message || textBlock || "Tool call failed"
    : undefined;

  const data =
    envelope && typeof envelope === "object" && "data" in envelope ? envelope.data : envelope;

  return {
    ok: !failed,
    data: data ?? null,
    message: envelope?.message,
    error: errorMsg,
    summary: textBlock,
  };
}

// ---------- public API ----------

export async function listTools(server: SwiggyServer = "food"): Promise<ToolInfo[]> {
  if (config.demoMode) {
    const f = loadFixture(server, "_tools_list", {});
    return ((f?.file.result as any)?.tools as ToolInfo[]) ?? [];
  }
  await ensureInitialized(server);
  const tools: ToolInfo[] = [];
  let cursor: string | undefined;
  do {
    const result = await rpc(server, "tools/list", cursor ? { cursor } : {}, {
      allowAuthRetry: true,
    });
    tools.push(...(result?.tools ?? []));
    cursor = result?.nextCursor;
  } while (cursor);
  if (config.recordFixtures) saveFixture(server, "_tools_list", {}, { tools });
  return tools;
}

export async function callTool(
  tool: string,
  args: Record<string, unknown> = {},
  server: SwiggyServer = "food",
): Promise<ToolCallResult> {
  const started = Date.now();

  if (UNSAFE_TOOLS.has(tool) && !config.allowRealOrder) {
    const error = `${tool} is blocked in this prototype (dry run). Set ALLOW_REAL_ORDER=1 only for the one agreed real order.`;
    pushTrace({
      server,
      tool,
      args,
      ms: 0,
      ok: false,
      error,
      source: "blocked",
      summary: `Not called: ${tool} is blocked, joining a Drop is a dry run`,
    });
    return { ok: false, data: null, error, raw: null, ms: 0, source: "live" };
  }

  if (config.demoMode && DEMO_CART_TOOLS.has(tool)) {
    // Carts change with every click, so replaying a recorded cart would be wrong.
    // Demo mode keeps a local cart built from recorded menu items instead.
    const raw = handleDemoCart(tool, args);
    const ms = Date.now() - started;
    const parsed = parseToolResult(raw);
    pushTrace({ server, tool, args, ms, ok: parsed.ok, error: parsed.error, source: "simulated", summary: describeCall(tool, args, parsed) });
    return { ...parsed, raw, ms, source: "simulated" };
  }

  if (config.demoMode) {
    const hit = loadFixture(server, tool, args);
    const ms = Date.now() - started;
    if (!hit) {
      const what = args.query ? `the search "${args.query}"` : args.restaurantId ? `${tool} for this restaurant` : tool;
      const known = args.query ? recordedQueries(server, tool).slice(0, 6) : [];
      const error =
        `Demo mode: ${what} wasn't recorded. Run npm run record (or turn DEMO_MODE off) to get real Swiggy results.` +
        (known.length ? ` Recorded searches: ${known.join(", ")}.` : "");
      pushTrace({ server, tool, args, ms, ok: false, error, source: "fixture", summary: error });
      return { ok: false, data: null, error, raw: null, ms, source: "fixture" };
    }
    const parsed = parseToolResult(hit.file.result);
    pushTrace({
      server,
      tool,
      args,
      ms,
      ok: parsed.ok,
      error: parsed.error,
      source: "fixture",
      fixtureMatch: hit.match,
      summary: describeCall(tool, args, parsed),
    });
    return { ...parsed, raw: hit.file.result, ms, source: "fixture", fixtureMatch: hit.match };
  }

  try {
    await ensureInitialized(server);
    const raw = await rpc(
      server,
      "tools/call",
      { name: tool, arguments: args },
      { allowAuthRetry: !UNSAFE_TOOLS.has(tool) },
    );
    const ms = Date.now() - started;
    const parsed = parseToolResult(raw);
    if (config.recordFixtures && parsed.ok) saveFixture(server, tool, args, raw);
    pushTrace({ server, tool, args, ms, ok: parsed.ok, error: parsed.error, source: "live", summary: describeCall(tool, args, parsed) });
    return { ...parsed, raw, ms, source: "live" };
  } catch (e) {
    const ms = Date.now() - started;
    const error = e instanceof Error ? e.message : String(e);
    pushTrace({ server, tool, args, ms, ok: false, error, source: "live", summary: error });
    if (e instanceof SwiggyAuthError) throw e; // UI shows "Sign in to Swiggy"
    return { ok: false, data: null, error, raw: null, ms, source: "live" };
  }
}

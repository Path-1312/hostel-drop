/**
 * Local stand-in for mcp.swiggy.com, following the documented contract:
 * RFC 8414 discovery, DCR at /auth/register, PKCE S256 at /auth/authorize + /auth/token
 * (JSON body, rotating refresh tokens), and stateless JSON-RPC at /food.
 * Data here is placeholder test data, not Swiggy data.
 */
import http from "node:http";
import crypto from "node:crypto";

export interface MockState {
  clients: Map<string, { redirect_uris: string[] }>;
  codes: Map<string, { challenge: string; redirect_uri: string; client_id: string }>;
  access: Set<string>;
  refresh: Set<string>;
  calls: { method: string; tool?: string; auth?: string }[];
  expireNextAccess: boolean;
}

export function startMockSwiggy(port = 0): Promise<{
  url: string;
  state: MockState;
  close: () => Promise<void>;
  authorize: (authUrl: string) => Promise<{ code: string; state: string }>;
}> {
  const state: MockState = {
    clients: new Map(),
    codes: new Map(),
    access: new Set(),
    refresh: new Set(),
    calls: [],
    expireNextAccess: false,
  };
  let base = "";

  const json = (res: http.ServerResponse, code: number, body: unknown) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const readBody = (req: http.IncomingMessage) =>
    new Promise<string>((r) => {
      let b = "";
      req.on("data", (c) => (b += c));
      req.on("end", () => r(b));
    });
  const issue = () => {
    const a = crypto.randomUUID();
    const r = crypto.randomUUID();
    state.access.add(a);
    state.refresh.add(r);
    return { access_token: a, refresh_token: r, token_type: "Bearer", expires_in: 432000, scope: "mcp:tools" };
  };

  const toolResult = (data: unknown) => ({
    content: [{ type: "text", text: "summary for the model" }],
    structuredContent: { success: true, data },
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, base);
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return json(res, 200, {
        issuer: `${base}/auth`,
        authorization_endpoint: `${base}/auth/authorize`,
        token_endpoint: `${base}/auth/token`,
        registration_endpoint: `${base}/auth/register`,
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url.pathname === "/auth/register" && req.method === "POST") {
      const body = JSON.parse(await readBody(req));
      const id = `client_${state.clients.size + 1}`;
      state.clients.set(id, { redirect_uris: body.redirect_uris });
      return json(res, 201, { client_id: id, redirect_uris: body.redirect_uris });
    }
    if (url.pathname === "/auth/authorize") {
      // Real Swiggy shows phone + OTP here; the mock approves immediately.
      const p = url.searchParams;
      const client = state.clients.get(p.get("client_id")!);
      if (!client || !client.redirect_uris.includes(p.get("redirect_uri")!)) {
        return json(res, 400, { error: "invalid_request" });
      }
      if (p.get("code_challenge_method") !== "S256") return json(res, 400, { error: "S256 only" });
      const code = crypto.randomUUID();
      state.codes.set(code, {
        challenge: p.get("code_challenge")!,
        redirect_uri: p.get("redirect_uri")!,
        client_id: p.get("client_id")!,
      });
      const back = new URL(p.get("redirect_uri")!);
      back.searchParams.set("code", code);
      back.searchParams.set("state", p.get("state")!);
      res.writeHead(302, { Location: back.toString() });
      return res.end();
    }
    if (url.pathname === "/auth/token" && req.method === "POST") {
      const b = JSON.parse(await readBody(req));
      if (b.grant_type === "authorization_code") {
        const c = state.codes.get(b.code);
        state.codes.delete(b.code);
        const expected = crypto.createHash("sha256").update(b.code_verifier ?? "").digest("base64url");
        if (!c || c.challenge !== expected || c.redirect_uri !== b.redirect_uri) {
          return json(res, 400, { error: "invalid_grant" });
        }
        return json(res, 200, issue());
      }
      if (b.grant_type === "refresh_token") {
        if (!state.refresh.has(b.refresh_token)) return json(res, 400, { error: "invalid_grant" });
        state.refresh.delete(b.refresh_token); // rotation
        return json(res, 200, issue());
      }
      return json(res, 400, { error: "unsupported_grant_type" });
    }
    if (url.pathname === "/food" && req.method === "POST") {
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      const msg = JSON.parse(await readBody(req));
      state.calls.push({ method: msg.method, tool: msg.params?.name, auth: token });
      if (state.expireNextAccess) {
        state.expireNextAccess = false;
        state.access.delete(token);
      }
      if (!state.access.has(token)) {
        return json(res, 401, { jsonrpc: "2.0", id: msg.id, error: { code: -32001, message: "auth" } });
      }
      if (msg.id === undefined) {
        res.writeHead(202);
        return res.end();
      }
      const ok = (result: unknown) => json(res, 200, { jsonrpc: "2.0", id: msg.id, result });
      switch (msg.method) {
        case "initialize":
          return ok({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mock-food" } });
        case "tools/list":
          return ok({
            tools: ["get_addresses", "search_restaurants", "search_menu", "place_food_order"].map((name) => ({
              name,
              inputSchema: { type: "object" },
            })),
          });
        case "tools/call": {
          const { name, arguments: args } = msg.params;
          if (name === "get_addresses") {
            return ok(
              toolResult({
                addresses: [{ id: "addr_hostelB", addressLine: "Hostel B, IIT Gandhinagar, Palaj", phoneNumber: "9876543210", addressTag: "Hostel" }],
                pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1, hasMore: false },
                resolution: { defaultAddressId: "addr_hostelB", resolutionSource: "ranked_saved_address", needsUserClarification: false, candidateAddressIds: [] },
              }),
            );
          }
          if (name === "search_restaurants") {
            if (!args?.query) {
              return ok({ isError: true, content: [{ type: "text", text: "query cannot be empty" }] });
            }
            return ok(
              toolResult({
                query: args.query,
                restaurants: [
                  { id: "r1", name: "Test Kitchen A", cuisines: ["North Indian"], deliveryTimeMinutes: 32 },
                  { id: "r2", name: "Test Kitchen B", cuisines: ["Biryani"], deliveryTimeMinutes: 52 },
                ],
              }),
            );
          }
          if (name === "search_menu") {
            // this one answers with the envelope only in the text block
            return ok({
              content: [{ type: "text", text: JSON.stringify({ success: true, data: { query: args.query, items: [{ name: "Test Roll", price: 129, menu_item_id: "m1" }] } }) }],
            });
          }
          return ok(toolResult({}));
        }
      }
      return json(res, 200, { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "no method" } });
    }
    json(res, 404, { error: "not found" });
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      base = `http://127.0.0.1:${addr.port}`;
      resolve({
        url: base,
        state,
        close: () => new Promise((r) => server.close(() => r())),
        authorize: async (authUrl: string) => {
          const res = await fetch(authUrl, { redirect: "manual" });
          const loc = new URL(res.headers.get("location")!);
          return { code: loc.searchParams.get("code")!, state: loc.searchParams.get("state")! };
        },
      });
    });
  });
}

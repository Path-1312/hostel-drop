/**
 * OAuth 2.1 + PKCE for Swiggy MCP, per mcp.swiggy.com/builders/docs/start/authenticate
 *
 *  - Discovery:  GET /.well-known/oauth-authorization-server
 *  - Register:   POST /auth/register   (Dynamic Client Registration, RFC 7591)
 *  - Authorize:  GET  /auth/authorize  (user signs in with phone + OTP)
 *  - Token:      POST /auth/token      (JSON body; also used for refresh, tokens rotate)
 *
 * Tokens live in .data/swiggy-tokens.json (git-ignored). This is a single-user
 * localhost prototype: one team Swiggy account drives the demo.
 */
import crypto from "node:crypto";
import { config } from "../config";
import { readJson, writeJson, removeJson } from "./store";

const SCOPE = "mcp:tools";
const CLIENT_FILE = "swiggy-client.json";
const TOKEN_FILE = "swiggy-tokens.json";
const PENDING_FILE = "swiggy-pending-auth.json";

export interface AuthServerMeta {
  issuer?: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
}

interface StoredClient {
  client_id: string;
  client_secret?: string;
  redirect_uri: string;
  registered_at: string;
}

export interface StoredTokens {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
  expires_at: number; // epoch ms
  obtained_at: number;
}

interface PendingAuth {
  state: string;
  code_verifier: string;
  redirect_uri: string;
  created_at: number;
}

export class SwiggyAuthError extends Error {
  constructor(
    message: string,
    public readonly needsLogin: boolean = true,
  ) {
    super(message);
    this.name = "SwiggyAuthError";
  }
}

// ---------- discovery ----------

let metaCache: { base: string; meta: AuthServerMeta } | null = null;

export async function discover(): Promise<AuthServerMeta> {
  const base = config.mcpBase;
  if (metaCache?.base === base) return metaCache.meta;
  const fallback: AuthServerMeta = {
    authorization_endpoint: `${base}/auth/authorize`,
    token_endpoint: `${base}/auth/token`,
    registration_endpoint: `${base}/auth/register`,
  };
  let meta = fallback;
  try {
    const res = await fetch(`${base}/.well-known/oauth-authorization-server`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const j = (await res.json()) as Partial<AuthServerMeta>;
      meta = {
        issuer: j.issuer,
        authorization_endpoint: j.authorization_endpoint || fallback.authorization_endpoint,
        token_endpoint: j.token_endpoint || fallback.token_endpoint,
        registration_endpoint: j.registration_endpoint || fallback.registration_endpoint,
      };
    }
  } catch {
    /* use documented defaults */
  }
  metaCache = { base, meta };
  return meta;
}

// ---------- PKCE ----------

const b64url = (buf: Buffer) => buf.toString("base64url");

export function createPkce() {
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

// ---------- client registration ----------

async function getOrRegisterClient(): Promise<StoredClient> {
  const redirect = config.redirectUri;
  const existing = readJson<StoredClient>(CLIENT_FILE);
  if (existing && existing.redirect_uri === redirect) return existing;

  const meta = await discover();
  const res = await fetch(meta.registration_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_name: "Hostel Drop prototype (Late Night Bytes, IITGN)",
      redirect_uris: [redirect],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new SwiggyAuthError(
      `Client registration failed (${res.status}): ${text.slice(0, 300)}`,
      false,
    );
  }
  const j = JSON.parse(text) as { client_id: string; client_secret?: string };
  const client: StoredClient = {
    client_id: j.client_id,
    client_secret: j.client_secret,
    redirect_uri: redirect,
    registered_at: new Date().toISOString(),
  };
  writeJson(CLIENT_FILE, client);
  return client;
}

// ---------- authorize ----------

/** Returns the Swiggy sign-in URL and remembers state + verifier for the callback. */
export async function beginLogin(): Promise<string> {
  const meta = await discover();
  const client = await getOrRegisterClient();
  const { verifier, challenge } = createPkce();
  const state = b64url(crypto.randomBytes(16));
  writeJson(PENDING_FILE, {
    state,
    code_verifier: verifier,
    redirect_uri: client.redirect_uri,
    created_at: Date.now(),
  } satisfies PendingAuth);

  const url = new URL(meta.authorization_endpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", client.client_id);
  url.searchParams.set("redirect_uri", client.redirect_uri);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  url.searchParams.set("scope", SCOPE);
  if (config.oauthResource) url.searchParams.set("resource", config.oauthResource);
  return url.toString();
}

// ---------- token endpoint ----------

async function postToken(body: Record<string, string>): Promise<StoredTokens> {
  const meta = await discover();
  const client = readJson<StoredClient>(CLIENT_FILE);
  if (!client) throw new SwiggyAuthError("No registered OAuth client. Sign in again.");
  const payload: Record<string, string> = { ...body, client_id: client.client_id };
  if (config.oauthResource) payload.resource = config.oauthResource;
  if (client.client_secret) payload.client_secret = client.client_secret;

  const res = await fetch(meta.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    // 400 invalid_grant => don't retry, re-authorize. 419 => session revoked.
    throw new SwiggyAuthError(`Token request failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const j = JSON.parse(text) as {
    access_token: string;
    refresh_token?: string;
    token_type?: string;
    expires_in?: number;
    scope?: string;
  };
  const now = Date.now();
  const tokens: StoredTokens = {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    token_type: j.token_type,
    scope: j.scope,
    // read expires_in from each response (docs show both 5 and 30 days)
    expires_at: now + (j.expires_in ?? 432000) * 1000,
    obtained_at: now,
  };
  writeJson(TOKEN_FILE, tokens);
  return tokens;
}

export async function finishLogin(code: string, state: string): Promise<StoredTokens> {
  const pending = readJson<PendingAuth>(PENDING_FILE);
  if (!pending || pending.state !== state) {
    throw new SwiggyAuthError("Sign-in state did not match. Start the sign-in again.");
  }
  // give the user 10 minutes for phone + OTP; the code itself is single-use and lives 120 s
  if (Date.now() - pending.created_at > 10 * 60 * 1000) {
    throw new SwiggyAuthError("Sign-in took too long. Start again.");
  }
  removeJson(PENDING_FILE);
  return postToken({
    grant_type: "authorization_code",
    code,
    code_verifier: pending.code_verifier,
    redirect_uri: pending.redirect_uri,
  });
}

let refreshing: Promise<StoredTokens> | null = null;

export async function refreshTokens(): Promise<StoredTokens> {
  if (refreshing) return refreshing; // one refresh at a time: refresh tokens rotate
  const current = readJson<StoredTokens>(TOKEN_FILE);
  if (!current?.refresh_token) throw new SwiggyAuthError("Not signed in to Swiggy.");
  refreshing = postToken({ grant_type: "refresh_token", refresh_token: current.refresh_token })
    .catch((e) => {
      removeJson(TOKEN_FILE);
      throw e;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Valid access token, refreshing when 60 s or less remain. */
export async function getAccessToken(): Promise<string> {
  const t = readJson<StoredTokens>(TOKEN_FILE);
  if (!t) throw new SwiggyAuthError("Not signed in to Swiggy.");
  if (t.expires_at - Date.now() <= 60_000) {
    return (await refreshTokens()).access_token;
  }
  return t.access_token;
}

export function authStatus() {
  const t = readJson<StoredTokens>(TOKEN_FILE);
  const c = readJson<StoredClient>(CLIENT_FILE);
  return {
    signedIn: !!t,
    expiresAt: t ? new Date(t.expires_at).toISOString() : null,
    clientRegistered: !!c,
    redirectUri: config.redirectUri,
  };
}

export async function logout(): Promise<void> {
  const t = readJson<StoredTokens>(TOKEN_FILE);
  if (t) {
    try {
      await fetch(`${config.mcpBase}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${t.access_token}` },
      });
    } catch {
      /* local logout still proceeds */
    }
  }
  removeJson(TOKEN_FILE);
}

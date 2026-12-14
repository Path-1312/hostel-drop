/**
 * Fixtures: real MCP responses saved to disk so DEMO_MODE can replay them and the
 * video never dies on a network or login hiccup.
 *
 * Layout: fixtures/<server>/<tool>/<slug>-<hash>.json  plus  _latest.json per tool
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config, type SwiggyServer } from "../config";

export interface FixtureFile {
  server: SwiggyServer;
  tool: string;
  args: Record<string, unknown>;
  recordedAt: string;
  result: unknown; // raw MCP tools/call result (phone numbers redacted)
}

export type FixtureMatch = "exact" | "same-query" | "latest";

const IGNORED_DEFAULTS: Record<string, unknown> = { offset: 0, page: 1 };

/** Stable form of the args, so "Biryani " and "biryani" hit the same fixture. */
export function normalizeArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(args).sort()) {
    let v = args[k];
    if (v === undefined || v === null) continue;
    if (k in IGNORED_DEFAULTS && v === IGNORED_DEFAULTS[k]) continue;
    if (typeof v === "string") v = v.trim().toLowerCase();
    out[k] = v;
  }
  return out;
}

export function fixtureKey(args: Record<string, unknown>): string {
  const norm = normalizeArgs(args);
  const hash = crypto.createHash("sha1").update(JSON.stringify(norm)).digest("hex").slice(0, 10);
  const label = String(norm.query ?? norm.restaurantId ?? norm.couponCode ?? "call");
  const slug = label.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40) || "call";
  return `${slug}-${hash}`;
}

const PHONE_KEYS = /^(phone|phoneNumber|mobile|mobileNumber|contactNumber)$/i;

/** Removes phone numbers before anything touches disk. */
export function redact<T>(value: T): T {
  if (Array.isArray(value)) return value.map(redact) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = PHONE_KEYS.test(k) && v ? "XXXXXXXXXX" : redact(v);
    }
    return out as T;
  }
  if (typeof value === "string" && /"(phone|phoneNumber|mobile|mobileNumber|contactNumber)"\s*:/i.test(value)) {
    // text content blocks sometimes carry the JSON envelope as a string
    try {
      return JSON.stringify(redact(JSON.parse(value))) as T;
    } catch {
      return value.replace(
        /("(?:phone|phoneNumber|mobile|mobileNumber|contactNumber)"\s*:\s*")[^"]*"/gi,
        '$1XXXXXXXXXX"',
      ) as T;
    }
  }
  return value;
}

function toolDir(server: SwiggyServer, tool: string) {
  return path.join(config.fixturesDir, server, tool);
}

export function saveFixture(
  server: SwiggyServer,
  tool: string,
  args: Record<string, unknown>,
  result: unknown,
): string {
  const dir = toolDir(server, tool);
  fs.mkdirSync(dir, { recursive: true });
  const file: FixtureFile = {
    server,
    tool,
    args: redact(args),
    recordedAt: new Date().toISOString(),
    result: redact(result),
  };
  let body = JSON.stringify(file, null, 2);
  if (tool === "get_addresses") {
    // the human-readable summary may print the phone number in plain text
    body = body.replace(/(\+91[\s-]?)?\b[6-9]\d{9}\b/g, "XXXXXXXXXX");
  }
  const name = `${fixtureKey(args)}.json`;
  fs.writeFileSync(path.join(dir, name), body);
  fs.writeFileSync(path.join(dir, "_latest.json"), body);
  return path.join(server, tool, name);
}

export function loadFixture(
  server: SwiggyServer,
  tool: string,
  args: Record<string, unknown>,
): { file: FixtureFile; match: FixtureMatch } | null {
  const dir = toolDir(server, tool);
  if (!fs.existsSync(dir)) return null;
  const read = (name: string) =>
    JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as FixtureFile;

  const exact = `${fixtureKey(args)}.json`;
  if (fs.existsSync(path.join(dir, exact))) return { file: read(exact), match: "exact" };

  const wantQuery = normalizeArgs(args).query;
  if (typeof wantQuery === "string") {
    for (const name of fs.readdirSync(dir)) {
      if (name === "_latest.json" || !name.endsWith(".json")) continue;
      const f = read(name);
      if (normalizeArgs(f.args).query === wantQuery) return { file: f, match: "same-query" };
    }
  }
  if (fs.existsSync(path.join(dir, "_latest.json"))) {
    return { file: read("_latest.json"), match: "latest" };
  }
  return null;
}

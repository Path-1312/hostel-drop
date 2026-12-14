import fs from "node:fs";
import path from "node:path";
import { config } from "../config";

/** Tiny JSON file store under .data/ (single-user localhost prototype). */
export function readJson<T>(name: string): T | null {
  const file = path.join(config.dataDir, name);
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export function writeJson(name: string, value: unknown): void {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const file = path.join(config.dataDir, name);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function removeJson(name: string): void {
  try {
    fs.unlinkSync(path.join(config.dataDir, name));
  } catch {
    /* already gone */
  }
}

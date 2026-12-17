/**
 * `npm run sim` (filmable) / `npm run dev:mock` (UI work). Starts the local Swiggy Food MCP
 * simulator (scripts/dev-swiggy.ts), signs in to it automatically, then runs `next dev` against it.
 *
 * Its tokens go to .data-dev/ and never touch your real Swiggy sign-in in .data/.
 * With --sim the rail tags every call "simulated" and the end card says it was a simulator.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { SIM_CLUSTER, startDevSwiggy } from "./dev-swiggy";

async function main() {
  const mock = await startDevSwiggy(Number(process.env.DEV_SWIGGY_PORT || 4010));
  const env: Record<string, string> = {
    SWIGGY_MCP_BASE: mock.url,
    HOSTEL_DROP_DATA_DIR: path.join(process.cwd(), ".data-dev"),
    DEMO_MODE: "0",
    RECORD_FIXTURES: "0",
    ALLOW_REAL_ORDER: "0",
    HOSTEL_ADDRESS_ID: "",
    APP_URL: "http://localhost:3000",
    SWIGGY_SIM: process.argv.includes("--sim") ? "1" : "0",
    HOSTEL_DROP_CLUSTER: SIM_CLUSTER.join("|"),
  };
  Object.assign(process.env, env);

  // Sign in the way the app does (DCR + PKCE), following the mock's instant redirect.
  const { beginLogin, finishLogin } = await import("../lib/swiggy/oauth");
  const res = await fetch(await beginLogin(), { redirect: "manual" });
  const back = new URL(res.headers.get("location")!);
  await finishLogin(back.searchParams.get("code")!, back.searchParams.get("state")!);
  console.log(`Swiggy Food MCP simulator on ${mock.url} (signed in, tokens in .data-dev/)${env.SWIGGY_SIM === "1" ? " · rail: simulated" : " · rail: dev mock"}`);

  const win = process.platform === "win32";
  const next = win
    ? spawn("npx next dev -p 3000", { stdio: "inherit", env: { ...process.env, ...env }, shell: true })
    : spawn("npx", ["next", "dev", "-p", "3000"], { stdio: "inherit", env: { ...process.env, ...env } });
  const stop = () => {
    // on Windows the shell wrapper would die and leave next running: kill the whole tree
    if (win && next.pid) spawn("taskkill", ["/pid", String(next.pid), "/T", "/F"], { stdio: "ignore" });
    else next.kill();
    mock.close().finally(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  next.on("exit", (code) => mock.close().finally(() => process.exit(code ?? 0)));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

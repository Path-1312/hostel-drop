import path from "node:path";

/** Server-side config. Read lazily so scripts can load .env.local first. */
export const config = {
  get appUrl() {
    return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  get mcpBase() {
    return (process.env.SWIGGY_MCP_BASE || "https://mcp.swiggy.com").replace(/\/$/, "");
  },
  get redirectUri() {
    return `${this.appUrl}/api/auth/callback`;
  },
  get demoMode() {
    return process.env.DEMO_MODE === "1";
  },
  get recordFixtures() {
    return process.env.RECORD_FIXTURES === "1";
  },
  get allowRealOrder() {
    return process.env.ALLOW_REAL_ORDER === "1";
  },
  /** Private state: OAuth client + tokens. Git-ignored. */
  get dataDir() {
    return process.env.HOSTEL_DROP_DATA_DIR || path.join(process.cwd(), ".data");
  },
  get fixturesDir() {
    return process.env.HOSTEL_DROP_FIXTURES_DIR || path.join(process.cwd(), "fixtures");
  },
};

export type SwiggyServer = "food" | "dineout";

/**
 * Wait until Baseball-Reference stops returning 429, then run the aggregator.
 * Usage: npx tsx src/wait-and-run.ts [--delay-ms 4000]
 */
import { spawn } from "node:child_process";
import { sleep } from "./fetch.js";

const PROBE_URL = "https://www.baseball-reference.com/players/a/";

async function probe(): Promise<{ limited: boolean; retryAfterSec?: number; status: number }> {
  const response = await fetch(PROBE_URL, {
    method: "GET",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      Accept: "text/html",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });

  // Drain body so the socket can close cleanly
  await response.arrayBuffer();

  if (response.status === 429 || response.status === 503) {
    const ra = Number(response.headers.get("retry-after") ?? "");
    return {
      limited: true,
      status: response.status,
      retryAfterSec: Number.isFinite(ra) && ra > 0 ? ra : 60,
    };
  }

  return { limited: false, status: response.status };
}

async function waitForAccess(): Promise<void> {
  for (;;) {
    const status = await probe();
    if (!status.limited) {
      console.error(`Access restored (HTTP ${status.status}).`);
      return;
    }

    // Respect Retry-After almost fully; only re-probe near the end.
    // Avoid frequent probes — they can refresh Cloudflare's ban window.
    const retryAfter = status.retryAfterSec ?? 60;
    const waitSec = Math.max(30, retryAfter - 15);
    const mins = (waitSec / 60).toFixed(1);
    console.error(
      `Rate-limited (HTTP ${status.status}, retry-after=${retryAfter}s). Sleeping ${mins} min before next probe…`,
    );
    await sleep(waitSec * 1000);
  }
}

async function main(): Promise<void> {
  const passthrough = process.argv.slice(2);
  console.error(`[${new Date().toISOString()}] Probing Baseball-Reference rate limit…`);
  await waitForAccess();
  console.error("Cooling down 45s before scrape…");
  await sleep(45_000);

  const delayFlagIdx = passthrough.indexOf("--delay-ms");
  const args =
    delayFlagIdx >= 0
      ? ["tsx", "src/index.ts", ...passthrough]
      : ["tsx", "src/index.ts", "--delay-ms", "4000", ...passthrough];

  console.error(`[${new Date().toISOString()}] Starting: npx ${args.join(" ")}`);

  const child = spawn("npx", args, {
    stdio: "inherit",
    cwd: process.cwd(),
    env: process.env,
  });

  const code: number = await new Promise((resolve) => {
    child.on("exit", (c) => resolve(c ?? 1));
  });
  process.exit(code);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";

const BASE_URL = "https://www.baseball-reference.com";

/** Browser-like UA — Cloudflare is aggressive toward obvious bots. */
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

/** Delay between network requests to avoid hammering Baseball-Reference. */
const DEFAULT_DELAY_MS = 3_000;
const MAX_RETRIES = 8;

/** Simple cookie jar shared across requests in this process. */
const cookieJar = new Map<string, string>();

export function cacheRoot(cwd = process.cwd()): string {
  return path.join(cwd, "cache");
}

export function directoryCachePath(letter: string, cwd = process.cwd()): string {
  return path.join(cacheRoot(cwd), "directories", `${letter}.html`);
}

export function playerCachePath(playerPath: string, cwd = process.cwd()): string {
  // playerPath like /players/a/aardsda01.shtml → a/aardsda01.shtml
  const relative = playerPath.replace(/^\/players\//, "");
  return path.join(cacheRoot(cwd), "players", relative);
}

/** Compact per-player FAQ extract (avoids keeping multi-MB HTML on disk). */
export function faqCachePath(playerPath: string, cwd = process.cwd()): string {
  const relative = playerPath
    .replace(/^\/players\//, "")
    .replace(/\.shtml$/i, ".json");
  return path.join(cacheRoot(cwd), "faqs", relative);
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function storeCookies(response: Response): void {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const setCookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : [response.headers.get("set-cookie")].filter((v): v is string => Boolean(v));

  for (const raw of setCookies) {
    const pair = raw.split(";", 1)[0];
    if (!pair) continue;
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    cookieJar.set(name, value);
  }
}

function cookieHeader(): string | undefined {
  if (cookieJar.size === 0) return undefined;
  return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function retryAfterMs(response: Response, attempt: number): number {
  const header = response.headers.get("retry-after");
  if (header) {
    const asNumber = Number(header);
    if (Number.isFinite(asNumber) && asNumber > 0) {
      // Respect server guidance, but never wait more than 65 minutes for one pause
      return Math.min(asNumber * 1000, 65 * 60 * 1000);
    }
  }
  // Exponential backoff: 15s, 30s, 60s, … capped at 10 minutes
  return Math.min(15_000 * 2 ** attempt, 10 * 60 * 1000);
}

export async function fetchHtml(
  url: string,
  options: { delayMs?: number } = {},
): Promise<string> {
  const delayMs = options.delayMs ?? DEFAULT_DELAY_MS;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const headers: Record<string, string> = {
      "User-Agent": USER_AGENT,
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
      "Upgrade-Insecure-Requests": "1",
      Referer: `${BASE_URL}/players/`,
    };
    const cookies = cookieHeader();
    if (cookies) headers.Cookie = cookies;

    let response: Response;
    try {
      response = await fetch(url, { headers });
    } catch (err) {
      if (attempt === MAX_RETRIES) throw err;
      const waitMs = Math.min(10_000 * 2 ** attempt, 120_000);
      console.error(
        `\nNetwork error fetching ${url}. Retrying in ${Math.round(waitMs / 1000)}s (attempt ${attempt + 1}/${MAX_RETRIES})…`,
      );
      await sleep(waitMs);
      continue;
    }

    storeCookies(response);

    if (response.status === 429 || response.status === 503) {
      if (attempt === MAX_RETRIES) {
        throw new Error(
          `HTTP ${response.status} fetching ${url} after ${MAX_RETRIES} retries`,
        );
      }
      const waitMs = retryAfterMs(response, attempt);
      const mins = (waitMs / 60_000).toFixed(1);
      console.error(
        `\nRate limited (${response.status}). Waiting ${mins} min (attempt ${attempt + 1}/${MAX_RETRIES})…`,
      );
      await sleep(waitMs);
      continue;
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching ${url}`);
    }

    const html = await response.text();
    if (delayMs > 0) {
      await sleep(delayMs);
    }
    return html;
  }

  throw new Error(`Failed to fetch ${url}`);
}

export async function readOrFetch(
  filePath: string,
  url: string,
  options: { force?: boolean; delayMs?: number } = {},
): Promise<{ html: string; fromCache: boolean }> {
  if (!options.force && (await exists(filePath))) {
    const html = await readFile(filePath, "utf8");
    return { html, fromCache: true };
  }

  const html = await fetchHtml(url, { delayMs: options.delayMs });
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, html, "utf8");
  return { html, fromCache: false };
}

export function absoluteUrl(playerPath: string): string {
  if (playerPath.startsWith("http")) return playerPath;
  return `${BASE_URL}${playerPath.startsWith("/") ? "" : "/"}${playerPath}`;
}

export { BASE_URL };

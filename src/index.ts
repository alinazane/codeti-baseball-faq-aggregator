import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { aggregateFaqs } from "./aggregate.js";
import {
  BASE_URL,
  directoryCachePath,
  faqCachePath,
  playerCachePath,
  readOrFetch,
} from "./fetch.js";
import { countLetterA, hasExactlyThreeAs } from "./names.js";
import { parseDirectoryPage, parsePlayerFaqQuestions } from "./parse.js";
import type { PlayerFaqs, PlayerRef } from "./types.js";

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

interface CliOptions {
  force: boolean;
  fetchOnly: boolean;
  fromCache: boolean;
  delayMs: number;
  letters: string[];
  limit?: number;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    force: false,
    fetchOnly: false,
    fromCache: false,
    delayMs: 2_000,
    letters: LETTERS,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--force") options.force = true;
    else if (arg === "--fetch-only") options.fetchOnly = true;
    else if (arg === "--from-cache") options.fromCache = true;
    else if (arg === "--delay-ms") {
      options.delayMs = Number(argv[++i]);
    } else if (arg === "--letters") {
      const raw = argv[++i] ?? "";
      options.letters = raw
        .toLowerCase()
        .split("")
        .filter((c) => /[a-z]/.test(c));
    } else if (arg === "--limit") {
      options.limit = Number(argv[++i]);
    } else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`Usage: npm start -- [options]

Options:
  --force          Re-download pages even if cached
  --fetch-only     Only download directory + matching player pages
  --from-cache     Never hit the network; fail if cache is missing
  --delay-ms <n>   Pause between network requests (default: 2000)
  --letters <str>  Subset of letters to process, e.g. "ab"
  --limit <n>      Cap matching players (useful for smoke tests)
  -h, --help       Show this help
`);
}

async function loadDirectories(options: CliOptions): Promise<PlayerRef[]> {
  const all: PlayerRef[] = [];
  const seen = new Set<string>();

  for (const letter of options.letters) {
    const filePath = directoryCachePath(letter);
    const url = `${BASE_URL}/players/${letter}/`;

    process.stderr.write(`Directory ${letter.toUpperCase()}… `);

    let html: string;
    if (options.fromCache) {
      const { readFile } = await import("node:fs/promises");
      try {
        html = await readFile(filePath, "utf8");
        process.stderr.write("cache\n");
      } catch {
        throw new Error(
          `Missing cached directory page for '${letter}' at ${filePath}. Run without --from-cache first.`,
        );
      }
    } else {
      const result = await readOrFetch(filePath, url, {
        force: options.force,
        delayMs: options.delayMs,
      });
      html = result.html;
      process.stderr.write(result.fromCache ? "cache\n" : "fetched\n");
    }

    for (const player of parseDirectoryPage(html)) {
      if (seen.has(player.path)) continue;
      seen.add(player.path);
      all.push(player);
    }
  }

  return all;
}

async function loadPlayerFaqs(
  players: PlayerRef[],
  options: CliOptions,
): Promise<PlayerFaqs[]> {
  const results: PlayerFaqs[] = [];

  for (let i = 0; i < players.length; i += 1) {
    const player = players[i]!;
    const htmlPath = playerCachePath(player.path);
    const faqPath = faqCachePath(player.path);
    process.stderr.write(
      `[${i + 1}/${players.length}] ${player.name}… `,
    );

    // Prefer compact FAQ cache
    if (!options.force) {
      try {
        const cached = JSON.parse(await readFile(faqPath, "utf8")) as {
          questions?: string[];
        };
        if (Array.isArray(cached.questions)) {
          process.stderr.write("faq-cache\n");
          results.push({ player, questions: cached.questions });
          continue;
        }
      } catch {
        // miss — fall through
      }
    }

    let html: string;
    if (options.fromCache) {
      try {
        html = await readFile(htmlPath, "utf8");
        process.stderr.write("html-cache\n");
      } catch {
        throw new Error(
          `Missing cached data for ${player.name} (looked for ${faqPath} and ${htmlPath})`,
        );
      }
    } else {
      const result = await readOrFetch(htmlPath, player.url, {
        force: options.force,
        delayMs: options.delayMs,
      });
      html = result.html;
      process.stderr.write(result.fromCache ? "html-cache\n" : "fetched\n");
    }

    const questions = parsePlayerFaqQuestions(html);
    await mkdir(path.dirname(faqPath), { recursive: true });
    await writeFile(
      faqPath,
      JSON.stringify({ name: player.name, url: player.url, questions }, null, 2),
      "utf8",
    );
    // Drop bulky HTML once FAQs are extracted to conserve disk
    try {
      await unlink(htmlPath);
    } catch {
      // ignore if already gone
    }

    results.push({ player, questions });
  }

  return results;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  console.error("Loading player directories…");
  const directoryPlayers = await loadDirectories(options);
  console.error(`Parsed ${directoryPlayers.length} unique players from directories.`);

  let matching = directoryPlayers.filter((p) => hasExactlyThreeAs(p.name));
  matching.sort((a, b) => a.name.localeCompare(b.name));

  if (options.limit !== undefined && Number.isFinite(options.limit)) {
    matching = matching.slice(0, options.limit);
  }

  console.error(
    `Players with exactly 3 letter a's: ${matching.length}` +
      (options.limit !== undefined ? ` (limit applied)` : ""),
  );

  // Always write the matching-player list for debugging
  const outputDir = path.join(process.cwd(), "output");
  await mkdir(outputDir, { recursive: true });
  await writeFile(
    path.join(outputDir, "matching-players.json"),
    JSON.stringify(
      matching.map((p) => ({
        name: p.name,
        url: p.url,
        aCount: countLetterA(p.name),
      })),
      null,
      2,
    ),
    "utf8",
  );

  if (options.fetchOnly) {
    console.error("Fetching matching player pages (--fetch-only)…");
    await loadPlayerFaqs(matching, options);
    console.error("Done fetching. Cached HTML is under ./cache/");
    return;
  }

  console.error("Loading FAQ sections for matching players…");
  const entries = await loadPlayerFaqs(matching, options);

  const emptyFaq = entries.filter((e) => e.questions.length === 0);
  if (emptyFaq.length > 0) {
    console.error(
      `Warning: ${emptyFaq.length} matching player(s) had no FAQ section.`,
    );
  }

  const result = aggregateFaqs(entries);
  const outPath = path.join(outputDir, "aggregation.json");
  await writeFile(outPath, JSON.stringify(result, null, 2), "utf8");

  // Compact summary without per-player debug lists
  const summary = {
    generatedAt: result.generatedAt,
    totalPlayersAggregated: result.totalPlayersAggregated,
    uniqueQuestionCount: result.uniqueQuestionCount,
    questions: result.questions.map((q) => ({
      question: q.question,
      playerCount: q.playerCount,
    })),
  };
  await writeFile(
    path.join(outputDir, "summary.json"),
    JSON.stringify(summary, null, 2),
    "utf8",
  );

  console.error("");
  console.error(`Wrote ${outPath}`);
  console.error(`Players aggregated: ${result.totalPlayersAggregated}`);
  console.error(`Unique questions:  ${result.uniqueQuestionCount}`);
  console.error("Top questions by player count:");
  for (const q of result.questions.slice(0, 15)) {
    console.error(`  ${q.playerCount}×  ${q.question}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

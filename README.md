# Baseball-Reference FAQ Aggregator (Codeti take-home)

Node/TypeScript script that:

1. Walks Baseball-Reference player directory pages (`/players/a/` … `/players/z/`)
2. Selects players whose **first + last name** contain **exactly three** letter `a`/`A`s  
   (e.g. **Tal Abernathy** matches; **David Aardsma** does not)
3. Collects FAQ questions from each matching player page
4. Aggregates **unique** questions (case-insensitive; player names treated as equivalent)
5. Writes JSON summarizing player count, unique questions, and per-question player counts

## Quick start

```bash
npm install

# Full pipeline (downloads HTML into ./cache, then aggregates)
npm start

# Or: fetch first, aggregate later from disk (recommended while iterating)
npm run fetch
npm run aggregate
```

Outputs land in `./output/`:

| File | Contents |
|------|----------|
| `summary.json` | Compact deliverable: totals + unique questions with counts |
| `aggregation.json` | Full result including per-question player lists |
| `matching-players.json` | Debug list of players that matched the 3-`a` filter |

## CLI flags

```text
npm start -- [options]

  --force          Re-download even if cached
  --fetch-only     Only populate ./cache
  --from-cache     Offline mode (no network)
  --delay-ms <n>   Delay between HTTP requests (default 2000; retries on 429)
  --letters <str>  Subset of letters, e.g. "ab"
  --limit <n>      Cap matching players (smoke tests)
```

Smoke test (letter A, 5 players):

```bash
npm start -- --letters a --limit 5
```

Self-checks (name counting + FAQ uniqueness rules from the brief):

```bash
npx tsx src/selfcheck.ts
```

## Design notes

- **Caching**: directory and player HTML are saved under `./cache/` so parsing/aggregation can be refined without re-scraping.
- **Rate limiting**: ~2s between requests by default, with exponential backoff on HTTP 429/503. Re-runs skip already-cached pages.
- **Name `a` counting**: diacritics are stripped first (`Acuña` → `Acuna`) so accented `a`s count; suffixes like `Jr.` / `Sr.` are ignored.
- **FAQ extraction**: questions come from `#div_faq h3` (with FAQPage JSON-LD as fallback).
- **Question equality**: lowercase + replace the player’s name (and possessive / first / last tokens) with a placeholder before comparing.

## Requirements

- Node.js 18+
- Network access to `www.baseball-reference.com` for the initial fetch

## Debrief

Please write your own short debrief in [`DEBRIEF.md`](./DEBRIEF.md) (the brief asks for that in your own words, not AI-generated).

# Debrief

Hey! Wrapping this up with a quick debrief.

## Assumptions / decisions I made

- Counted both `a` and `A` across the first and last name after normalizing accents (so `Acuña` becomes `Acuna`) and ignored suffixes like Jr./Sr. That seemed to match the examples best.
- For FAQ uniqueness, I lowercased each question and replaced the player's name (including possessive, first name, and last name) with a placeholder. That way questions like *"When was David Aardsma born?"* and *"When was Henry Aaron born?"* are treated as the same template.
- I started by caching the raw HTML and parsing from disk, as recommended. Once I realized each page was around 300 KB and I was running low on disk space, I switched to storing only the extracted FAQ JSON and deleted the HTML after parsing.
- Added rate limiting (around 4 seconds between requests) along with retries for 429 responses and connection timeouts. I couldn't find an official API, so I scraped the static HTML pages, using `#div_faq` and falling back to JSON-LD when needed.
- Final outputs are in:
  - `output/summary.json` – compact final results
  - `output/aggregation.json` – includes per-question player lists for debugging

## Challenges I ran into

- Cloudflare rate-limited me pretty aggressively early on (HTTP 429s with 30–60 minute `Retry-After` headers), so a good portion of the total runtime was spent waiting rather than coding.
- I also hit connection timeouts during the scrape and had to resume from the cached data.
- My machine ran out of disk space (`ENOSPC`) while caching full HTML pages. I cleared some local package caches and changed the caching strategy midway through.
- Final numbers:
  - ~23.5k players in the directory
  - **895** players with exactly three `a`'s in their names
  - **57** unique FAQ question templates
- Not every player has every FAQ template (pitchers vs. batters, drafted vs. undrafted, etc.), which is why some questions have counts like **885/895** instead of **895/895**.
- Overall wall-clock time was fairly long, but most of that was waiting on rate limits and retries. The actual implementation itself was closer to half a day's work.

## Things I learned

- Baseball-Reference is more aggressively rate-limited than I expected. Even with polite delays, scraping the player directory and profile pages at scale can still trigger Cloudflare.
- Caching full HTML for every player consumes a lot more disk space than expected. Storing only the extracted FAQ data is much more practical once the parser is working.
- The FAQ sections aren't completely uniform across players (pitchers vs. batters, drafted vs. undrafted, nicknames, etc.), so the overall set of unique question templates is larger than it first appears.
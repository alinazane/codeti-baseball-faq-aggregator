import * as cheerio from "cheerio";
import type { PlayerRef } from "./types.js";
import { absoluteUrl } from "./fetch.js";

/**
 * Parse an index page (/players/{letter}/) into unique player refs.
 * Only links inside #div_players_ are used (avoids nav / related-player noise).
 */
export function parseDirectoryPage(html: string): PlayerRef[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const players: PlayerRef[] = [];

  const root = $("#div_players_");
  const links =
    root.length > 0 ? root.find('a[href^="/players/"]') : $('a[href^="/players/"]');

  links.each((_, el) => {
    const href = $(el).attr("href");
    const name = $(el).text().trim();
    if (!href || !name) return;

    // Expect /players/{letter}/{id}.shtml
    if (!/^\/players\/[a-z]\/[a-z0-9]+\.shtml$/i.test(href)) return;
    if (seen.has(href)) return;
    seen.add(href);

    players.push({
      name,
      path: href,
      url: absoluteUrl(href),
    });
  });

  return players;
}

/**
 * Extract FAQ question strings from a player page.
 * Prefers #div_faq h3 nodes; falls back to FAQPage JSON-LD if present.
 */
export function parsePlayerFaqQuestions(html: string): string[] {
  const $ = cheerio.load(html);
  const questions: string[] = [];
  const seen = new Set<string>();

  const add = (raw: string) => {
    const q = raw.replace(/\s+/g, " ").trim();
    if (!q) return;
    const key = q.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    questions.push(q);
  };

  $("#div_faq h3").each((_, el) => {
    add($(el).text());
  });

  if (questions.length > 0) return questions;

  // Fallback: FAQPage JSON-LD embedded on the page
  $('script[type="application/ld+json"]').each((_, el) => {
    const text = $(el).text();
    if (!text.includes("FAQPage")) return;
    try {
      const data = JSON.parse(text) as {
        "@type"?: string;
        mainEntity?: Array<{ name?: string; "@type"?: string }>;
      };
      if (data["@type"] !== "FAQPage" || !Array.isArray(data.mainEntity)) return;
      for (const entity of data.mainEntity) {
        if (entity?.name) add(entity.name);
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  });

  return questions;
}

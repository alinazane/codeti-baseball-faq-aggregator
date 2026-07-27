import { nameTokensForNormalization, stripDiacritics } from "./names.js";
import type { AggregatedQuestion, AggregationResult, PlayerFaqs } from "./types.js";

const NAME_PLACEHOLDER = "{NAME}";

/**
 * Normalize a FAQ question for uniqueness:
 * - case-insensitive
 * - player name(s) replaced with a placeholder
 */
export function normalizeQuestion(question: string, playerName: string): string {
  let text = stripDiacritics(question);

  for (const token of nameTokensForNormalization(playerName)) {
    const escaped = escapeRegExp(stripDiacritics(token));
    text = text.replace(new RegExp(escaped, "gi"), NAME_PLACEHOLDER);
  }

  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();
}

/**
 * Collapse player-specific FAQs into a unique question set with counts.
 */
export function aggregateFaqs(entries: PlayerFaqs[]): AggregationResult {
  const byKey = new Map<
    string,
    {
      question: string;
      players: Set<string>;
    }
  >();

  for (const entry of entries) {
    const playerKeysSeen = new Set<string>();

    for (const raw of entry.questions) {
      const key = normalizeQuestion(raw, entry.player.name);
      if (!key || playerKeysSeen.has(key)) continue;
      playerKeysSeen.add(key);

      const existing = byKey.get(key);
      if (existing) {
        existing.players.add(entry.player.name);
      } else {
        // Store a name-anonymized display form for readability
        const display = stripDiacritics(raw);
        let anonymized = display;
        for (const token of nameTokensForNormalization(entry.player.name)) {
          anonymized = anonymized.replace(
            new RegExp(escapeRegExp(stripDiacritics(token)), "gi"),
            "PLAYER",
          );
        }
        byKey.set(key, {
          question: anonymized.replace(/\s+/g, " ").trim(),
          players: new Set([entry.player.name]),
        });
      }
    }
  }

  const questions: AggregatedQuestion[] = [...byKey.entries()]
    .map(([normalizedKey, value]) => ({
      question: value.question,
      normalizedKey,
      playerCount: value.players.size,
      players: [...value.players].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => {
      if (b.playerCount !== a.playerCount) return b.playerCount - a.playerCount;
      return a.question.localeCompare(b.question);
    });

  return {
    generatedAt: new Date().toISOString(),
    source: "https://www.baseball-reference.com/players/",
    totalPlayersAggregated: entries.length,
    uniqueQuestionCount: questions.length,
    questions,
    players: entries
      .map((e) => ({
        name: e.player.name,
        url: e.player.url,
        aCount: 3,
        questionCount: e.questions.length,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

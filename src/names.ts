/**
 * Name helpers: count letter "a" and prepare tokens for FAQ normalization.
 */

/** Strip diacritics so á/Á count as a (Acuña → Acuna). */
export function stripDiacritics(input: string): string {
  return input.normalize("NFD").replace(/\p{M}/gu, "");
}

/** Remove common name suffixes (Jr., Sr., II, …) from a display name. */
export function stripNameSuffix(name: string): string {
  return name
    .replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)\s*$/i, "")
    .trim();
}

/**
 * Count case-insensitive ASCII letter "a" in first + last name.
 * Diacritics are stripped first so accented a's count.
 */
export function countLetterA(displayName: string): number {
  const normalized = stripDiacritics(stripNameSuffix(displayName)).toLowerCase();
  let count = 0;
  for (const ch of normalized) {
    if (ch === "a") count += 1;
  }
  return count;
}

export function hasExactlyThreeAs(displayName: string): boolean {
  return countLetterA(displayName) === 3;
}

/**
 * Build replacement tokens for a player name so FAQ text can be anonymized.
 * Includes full name, possessive, and (when multi-word) first / last alone.
 */
export function nameTokensForNormalization(displayName: string): string[] {
  const base = stripNameSuffix(displayName).trim();
  const ascii = stripDiacritics(base);
  const tokens = new Set<string>();

  for (const variant of [base, ascii]) {
    if (!variant) continue;
    tokens.add(variant);
    tokens.add(`${variant}'s`);
    tokens.add(`${variant}’s`); // curly apostrophe

    const parts = variant.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const first = parts[0]!;
      const last = parts[parts.length - 1]!;
      // Only replace standalone first/last when reasonably distinctive (>= 3 chars)
      // to avoid nuking words like "is" / "a".
      if (first.length >= 3) {
        tokens.add(first);
        tokens.add(`${first}'s`);
        tokens.add(`${first}’s`);
      }
      if (last.length >= 3) {
        tokens.add(last);
        tokens.add(`${last}'s`);
        tokens.add(`${last}’s`);
      }
    }
  }

  // Longest first so "David Aardsma's" wins over "David" / "Aardsma"
  return [...tokens].sort((a, b) => b.length - a.length);
}

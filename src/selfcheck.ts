import assert from "node:assert/strict";
import { aggregateFaqs, normalizeQuestion } from "./aggregate.js";
import { countLetterA, hasExactlyThreeAs } from "./names.js";
import { parseDirectoryPage, parsePlayerFaqQuestions } from "./parse.js";

// --- name counting (brief examples) ---
assert.equal(countLetterA("David Aardsma"), 4);
assert.equal(hasExactlyThreeAs("David Aardsma"), false);
assert.equal(countLetterA("Tal Abernathy"), 3);
assert.equal(hasExactlyThreeAs("Tal Abernathy"), true);
assert.equal(countLetterA("Henry Aaron"), 2);

// Accented names: á counts as a after normalization
assert.equal(countLetterA("Ronald Acuña Jr."), 3);
assert.equal(countLetterA("Oscar Azócar"), 3);

// --- question normalization (brief examples) ---
const q1 = normalizeQuestion("When was David Aardsma born?", "David Aardsma");
const q2 = normalizeQuestion("When was Henry Aaron born?", "Henry Aaron");
assert.equal(q1, q2);

const q3 = normalizeQuestion("How old is Tal Abernathy?", "Tal Abernathy");
const q4 = normalizeQuestion("HOW OLD IS HENRY AARON?", "Henry Aaron");
assert.equal(q3, q4);

// --- directory / FAQ parsing smoke ---
const dirHtml = `
<div id="div_players_">
  <p>
    <a href="/players/a/aardsda01.shtml">David Aardsma</a>
    <a href="/players/a/abernte01.shtml">Tal Abernathy</a>
    <a href="/players/a/aardsda01.shtml">David Aardsma</a>
  </p>
</div>`;
const players = parseDirectoryPage(dirHtml);
assert.equal(players.length, 2);
assert.equal(players[0]!.name, "David Aardsma");

const faqHtml = `
<div id="div_faq">
  <h3>How old is David Aardsma?</h3>
  <p>David Aardsma is 44 years old.</p>
  <h3>When was David Aardsma born?</h3>
  <p>…</p>
</div>`;
const faqs = parsePlayerFaqQuestions(faqHtml);
assert.deepEqual(faqs, [
  "How old is David Aardsma?",
  "When was David Aardsma born?",
]);

const aggregated = aggregateFaqs([
  {
    player: {
      name: "David Aardsma",
      path: "/players/a/aardsda01.shtml",
      url: "https://www.baseball-reference.com/players/a/aardsda01.shtml",
    },
    questions: ["When was David Aardsma born?", "How old is David Aardsma?"],
  },
  {
    player: {
      name: "Henry Aaron",
      path: "/players/a/aaronha01.shtml",
      url: "https://www.baseball-reference.com/players/a/aaronha01.shtml",
    },
    questions: ["When was Henry Aaron born?", "How old is Henry Aaron?"],
  },
]);
assert.equal(aggregated.totalPlayersAggregated, 2);
assert.equal(aggregated.uniqueQuestionCount, 2);
assert.equal(aggregated.questions[0]!.playerCount, 2);

console.log("All self-checks passed.");

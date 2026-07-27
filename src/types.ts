export interface PlayerRef {
  name: string;
  url: string;
  path: string;
}

export interface PlayerFaqs {
  player: PlayerRef;
  questions: string[];
}

export interface AggregatedQuestion {
  /** Representative display form (first seen casing preserved). */
  question: string;
  /** Name- and case-normalized key used for uniqueness. */
  normalizedKey: string;
  playerCount: number;
  /** Player names this question appeared for (debug / posterity). */
  players: string[];
}

export interface AggregationResult {
  generatedAt: string;
  source: string;
  totalPlayersAggregated: number;
  uniqueQuestionCount: number;
  questions: AggregatedQuestion[];
  /** Matching players included in the aggregation (debug / posterity). */
  players: Array<{
    name: string;
    url: string;
    aCount: number;
    questionCount: number;
  }>;
}

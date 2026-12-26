import type { IjfArticle } from "./source.js";

/**
 * Every behaviour the judo module can perform, as a stable id (ADR-0005).
 *
 * Rules for this list:
 * - An id is never renamed or removed, and its meaning never changes. New behaviour gets a new id.
 * - `capabilities.test.ts` locks the list, so a rename or removal fails CI and only additions pass.
 * - `ijf` names the article in the IJF Refereeing Rules (21.01.2026) that the behaviour comes from.
 *   `null` means the behaviour is not in the IJF rules and exists for national or youth packages.
 */
export const JUDO_CAPABILITIES = {
  "judo.score.ippon": { ijf: { article: "14" } },
  "judo.score.waza-ari": { ijf: { article: "15" } },
  "judo.score.yuko": { ijf: { article: "15" } },
  "judo.score.waza-ari-awasete-ippon": { ijf: { article: "16" } },

  "judo.penalty.shido": { ijf: { article: "18.1" } },
  "judo.penalty.hansoku-make.accumulated": { ijf: { article: "18" } },
  "judo.penalty.hansoku-make.direct": { ijf: { article: "18" } },
  "judo.penalty.hansoku-make.excluded": { ijf: { article: "18" } },
  "judo.penalty.restricted-technique": { ijf: null },

  "judo.timer.match": { ijf: { article: "6" } },
  "judo.timer.golden-score": { ijf: { article: "13.4" } },
  "judo.timer.osaekomi": { ijf: { article: "7" } },
  "judo.timer.fusen-countdown": { ijf: { article: "19" } },
  "judo.timer.medical": { ijf: null },

  "judo.medical.treatment-count": { ijf: { article: "20" } },

  "judo.decision.full-time-by-score": { ijf: { article: "13.3" } },
  "judo.decision.full-time-by-shido": { ijf: null },
  "judo.decision.golden-score": { ijf: { article: "13.4" } },
  "judo.decision.golden-score-osaekomi-first-threshold": { ijf: { article: "13.4" } },
  "judo.decision.hantei": { ijf: null },
  "judo.decision.draw": { ijf: null },

  "judo.win.fusen-gachi": { ijf: { article: "19" } },
  "judo.win.kiken-gachi": { ijf: { article: "19" } },
} as const satisfies Record<string, { ijf: IjfArticle | null }>;

export type JudoCapability = keyof typeof JUDO_CAPABILITIES;

/** All capability ids, sorted. */
export function judoCapabilityIds(): JudoCapability[] {
  return (Object.keys(JUDO_CAPABILITIES) as JudoCapability[]).sort();
}

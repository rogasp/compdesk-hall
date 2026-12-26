/**
 * The rule text this module was checked against. S1.2 rule packages cite their own sources per value
 * (ADR-0005); this reference only says where each capability comes from. The articles cited by the
 * capabilities read the same in the SOR of 14 August 2026, which the IJF package pins.
 */
export const IJF_REFEREEING_RULES_2026 = {
  document: "IJF Sport and Organisation Rules, Appendix D: IJF Refereeing Rules",
  version: "21.01.2026",
  publisher: "International Judo Federation",
} as const;

/** An article in the IJF refereeing rules, for example `{ article: "13.4" }`. */
export type IjfArticle = { article: string };

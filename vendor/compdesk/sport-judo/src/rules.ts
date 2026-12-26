import { err, ok, type Result } from "@compdesk/kernel";
import type { JudoCapability } from "./capabilities.js";

/**
 * The values a judo rule package chooses within the module's capabilities (ADR-0005).
 *
 * This is only the value set. The package envelope (semantic version, checksum, inheritance and a
 * source per value) and the real IJF values are slice S1.2.
 */
export type JudoRules = {
  scores: {
    /** Yuko is in use (IJF 2026: yes). */
    yuko: boolean;
    /** How many waza-ari make ippon (IJF: 2). `null` means waza-ari never add up. */
    wazaAriForIppon: number | null;
  };
  /** Regular contest time in seconds. */
  matchSeconds: number;
  /** Whether a scored ippon is meant to stop the clock. A category may override it (S1.13). */
  ipponStopsClock: boolean;
  osaekomi: {
    /** Seconds of osaekomi for yuko, or `null` when yuko is not in use. */
    yukoSeconds: number | null;
    wazaAriSeconds: number;
    ipponSeconds: number;
  };
  shido: {
    /** The shido count that becomes hansoku-make (IJF: 3, i.e. the third shido). */
    hansokuMakeAt: number;
    /** Fewer shido wins when the technical scores are equal at full time. Not IJF. */
    decidesAtFullTime: boolean;
    /** A shido difference decides in golden score. Not IJF: there it decides only at hansoku-make. */
    decidesInGoldenScore: boolean;
  };
  /** What happens when regular time ends with equal technical scores. */
  fullTimeTie: "golden-score" | "hantei" | "draw";
  goldenScore: {
    /** `null` = no limit (IJF). */
    limitSeconds: number | null;
    /** An osaekomi started in golden score ends the contest at the first score threshold (IJF: yuko). */
    osaekomiEndsAtFirstThreshold: boolean;
    /** What happens when the golden-score limit is reached. Required when there is a limit. */
    afterLimit: "hantei" | "draw" | null;
  };
  medical: {
    /** Treatments allowed per athlete in one contest; one more gives kiken-gachi (IJF SOR 14 Aug 2026: 2, for bleeding). */
    treatmentsAllowed: number | null;
    /** An optional time limit per treatment, in seconds. Not IJF. */
    timerSeconds: number | null;
  };
  /**
   * Technique groups that are not allowed, for example in youth packages; using one gives direct
   * hansoku-make. Empty for IJF seniors.
   */
  restrictedTechniques: RestrictedTechniqueGroup[];
  /** Seconds the board counts down for an absent athlete before fusen-gachi (IJF: 30). */
  fusenCountdownSeconds: number | null;
};

/** Kodokan technique groups a package can restrict. Only add new groups; never rename one. */
export type RestrictedTechniqueGroup = "shime-waza" | "kansetsu-waza";

/** A validation error as a code plus the field, never as text (R5.7: the UI translates). */
export type JudoRuleError = { code: JudoRuleErrorCode; field: string };

export type JudoRuleErrorCode =
  | "not-a-positive-integer"
  | "not-a-non-negative-integer"
  | "yuko-needs-osaekomi-seconds"
  | "osaekomi-seconds-without-yuko"
  | "osaekomi-not-increasing"
  | "limit-needs-after-limit"
  | "after-limit-without-limit"
  | "duplicate-restricted-technique";

const isPositiveInt = (n: unknown): boolean => Number.isInteger(n) && (n as number) > 0;
const isNonNegativeInt = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 0;

/** Checks one rule set and returns every error, not only the first. */
export function validateJudoRules(rules: JudoRules): Result<JudoRules, JudoRuleError[]> {
  const errors: JudoRuleError[] = [];
  const positive = (value: unknown, field: string) => {
    if (!isPositiveInt(value)) errors.push({ code: "not-a-positive-integer", field });
  };
  const optionalPositive = (value: unknown, field: string) => {
    if (value !== null) positive(value, field);
  };

  positive(rules.matchSeconds, "matchSeconds");
  optionalPositive(rules.scores.wazaAriForIppon, "scores.wazaAriForIppon");
  positive(rules.osaekomi.wazaAriSeconds, "osaekomi.wazaAriSeconds");
  positive(rules.osaekomi.ipponSeconds, "osaekomi.ipponSeconds");
  optionalPositive(rules.osaekomi.yukoSeconds, "osaekomi.yukoSeconds");
  positive(rules.shido.hansokuMakeAt, "shido.hansokuMakeAt");
  optionalPositive(rules.goldenScore.limitSeconds, "goldenScore.limitSeconds");
  optionalPositive(rules.medical.timerSeconds, "medical.timerSeconds");
  optionalPositive(rules.fusenCountdownSeconds, "fusenCountdownSeconds");
  if (
    rules.medical.treatmentsAllowed !== null &&
    !isNonNegativeInt(rules.medical.treatmentsAllowed)
  ) {
    errors.push({ code: "not-a-non-negative-integer", field: "medical.treatmentsAllowed" });
  }

  const { yukoSeconds, wazaAriSeconds, ipponSeconds } = rules.osaekomi;
  if (rules.scores.yuko && yukoSeconds === null) {
    errors.push({ code: "yuko-needs-osaekomi-seconds", field: "osaekomi.yukoSeconds" });
  }
  if (!rules.scores.yuko && yukoSeconds !== null) {
    errors.push({ code: "osaekomi-seconds-without-yuko", field: "osaekomi.yukoSeconds" });
  }
  if (
    !(wazaAriSeconds < ipponSeconds) ||
    (yukoSeconds !== null && !(yukoSeconds < wazaAriSeconds))
  ) {
    errors.push({ code: "osaekomi-not-increasing", field: "osaekomi" });
  }

  if (rules.goldenScore.limitSeconds !== null && rules.goldenScore.afterLimit === null) {
    errors.push({ code: "limit-needs-after-limit", field: "goldenScore.afterLimit" });
  }
  if (rules.goldenScore.limitSeconds === null && rules.goldenScore.afterLimit !== null) {
    errors.push({ code: "after-limit-without-limit", field: "goldenScore.afterLimit" });
  }

  if (new Set(rules.restrictedTechniques).size !== rules.restrictedTechniques.length) {
    errors.push({ code: "duplicate-restricted-technique", field: "restrictedTechniques" });
  }

  return errors.length === 0 ? ok(rules) : err(errors);
}

/** The capabilities a rule set uses. A package may only use capabilities the module has. */
export function capabilitiesUsed(rules: JudoRules): JudoCapability[] {
  const used = new Set<JudoCapability>([
    "judo.score.ippon",
    "judo.score.waza-ari",
    "judo.penalty.shido",
    "judo.penalty.hansoku-make.accumulated",
    "judo.penalty.hansoku-make.direct",
    "judo.penalty.hansoku-make.excluded",
    "judo.timer.match",
    "judo.timer.osaekomi",
    "judo.decision.full-time-by-score",
    "judo.win.kiken-gachi",
  ]);
  if (rules.scores.yuko) used.add("judo.score.yuko");
  if (rules.scores.wazaAriForIppon !== null) used.add("judo.score.waza-ari-awasete-ippon");
  if (rules.shido.decidesAtFullTime) used.add("judo.decision.full-time-by-shido");
  if (rules.fullTimeTie === "golden-score") {
    used.add("judo.timer.golden-score");
    used.add("judo.decision.golden-score");
    if (rules.goldenScore.osaekomiEndsAtFirstThreshold)
      used.add("judo.decision.golden-score-osaekomi-first-threshold");
  }
  const outcomes = [rules.fullTimeTie, rules.goldenScore.afterLimit];
  if (outcomes.includes("hantei")) used.add("judo.decision.hantei");
  if (outcomes.includes("draw")) used.add("judo.decision.draw");
  if (rules.medical.treatmentsAllowed !== null) used.add("judo.medical.treatment-count");
  if (rules.medical.timerSeconds !== null) used.add("judo.timer.medical");
  if (rules.restrictedTechniques.length > 0) used.add("judo.penalty.restricted-technique");
  if (rules.fusenCountdownSeconds !== null) {
    used.add("judo.timer.fusen-countdown");
    used.add("judo.win.fusen-gachi");
  }
  return [...used].sort();
}

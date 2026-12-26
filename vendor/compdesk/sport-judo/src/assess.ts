import type { JudoRules } from "./rules.js";

export type Side = "white" | "blue";

/** What one athlete has on the board. Corrections change the tally; the engine (S1.3) builds it from the log. */
export type SideTally = {
  ippon: number;
  wazaAri: number;
  yuko: number;
  shido: number;
  /** A direct hansoku-make was given (either kind). */
  hansokuMake: boolean;
};

export type Tally = Record<Side, SideTally>;

/**
 * Where the contest is. The clock itself is the engine's job (S1.3); it tells this module which
 * period is running and whether its time is up.
 */
export type Phase = "regular" | "regular-time-up" | "golden-score" | "golden-score-time-up";

export type WinMethod =
  "ippon" | "waza-ari-awasete-ippon" | "hansoku-make" | "score" | "shido" | "golden-score";

/**
 * A suggestion for the operator, never a final result: a match never ends by itself (Roger,
 * 2026-12-06). The operator confirms with "End match" and picks how and who won.
 *
 * - `decided`: the board shows a deciding event.
 * - `officials`: the rules leave it to the officials (both hansoku-make, simultaneous ippon).
 * - `continue`: nothing decides yet; `next` says what follows when the period is over.
 */
export type Assessment =
  | { kind: "decided"; winner: Side; method: WinMethod }
  | { kind: "officials"; reason: "both-hansoku-make" | "both-ippon" }
  | { kind: "continue"; next: "golden-score" | "hantei" | "draw" | null };

const other = (side: Side): Side => (side === "white" ? "blue" : "white");

function hasHansokuMake(t: SideTally, rules: JudoRules): boolean {
  return t.hansokuMake || t.shido >= rules.shido.hansokuMakeAt;
}

export function ipponMethod(t: SideTally, rules: JudoRules): WinMethod | null {
  if (t.ippon >= 1) return "ippon";
  const n = rules.scores.wazaAriForIppon;
  if (n !== null && t.wazaAri >= n) return "waza-ari-awasete-ippon";
  return null;
}

/** Compares technical scores: ippon, then waza-ari, then yuko. Positive means white leads. */
export function compareScores(white: SideTally, blue: SideTally, rules: JudoRules): number {
  const yuko = rules.scores.yuko ? white.yuko - blue.yuko : 0;
  return white.ippon - blue.ippon || white.wazaAri - blue.wazaAri || yuko;
}

/**
 * Evaluates the whole tally every time, so a correction can also un-decide a match.
 * The checks follow IJF Refereeing Rules (21.01.2026) articles 13, 16 and 18, with the rule set
 * choosing the values.
 */
export function assess(tally: Tally, phase: Phase, rules: JudoRules): Assessment {
  const whiteOut = hasHansokuMake(tally.white, rules);
  const blueOut = hasHansokuMake(tally.blue, rules);
  if (whiteOut && blueOut) return { kind: "officials", reason: "both-hansoku-make" };
  if (whiteOut || blueOut) {
    return { kind: "decided", winner: other(whiteOut ? "white" : "blue"), method: "hansoku-make" };
  }

  const whiteIppon = ipponMethod(tally.white, rules);
  const blueIppon = ipponMethod(tally.blue, rules);
  if (whiteIppon && blueIppon) return { kind: "officials", reason: "both-ippon" };
  if (whiteIppon) return { kind: "decided", winner: "white", method: whiteIppon };
  if (blueIppon) return { kind: "decided", winner: "blue", method: blueIppon };

  const lead = compareScores(tally.white, tally.blue, rules);
  const leader: Side | null = lead > 0 ? "white" : lead < 0 ? "blue" : null;
  const fewerShido: Side | null =
    tally.white.shido < tally.blue.shido
      ? "white"
      : tally.blue.shido < tally.white.shido
        ? "blue"
        : null;

  switch (phase) {
    case "regular":
      return { kind: "continue", next: null };
    case "regular-time-up":
      if (leader) return { kind: "decided", winner: leader, method: "score" };
      if (rules.shido.decidesAtFullTime && fewerShido)
        return { kind: "decided", winner: fewerShido, method: "shido" };
      return { kind: "continue", next: rules.fullTimeTie };
    case "golden-score":
    case "golden-score-time-up":
      if (leader) return { kind: "decided", winner: leader, method: "golden-score" };
      if (rules.shido.decidesInGoldenScore && fewerShido) {
        return { kind: "decided", winner: fewerShido, method: "golden-score" };
      }
      return {
        kind: "continue",
        next: phase === "golden-score-time-up" ? rules.goldenScore.afterLimit : null,
      };
  }
}

/** The score an osaekomi has reached after `seconds`, or null. */
export function osaekomiScore(
  seconds: number,
  rules: JudoRules,
): "yuko" | "waza-ari" | "ippon" | null {
  const { yukoSeconds, wazaAriSeconds, ipponSeconds } = rules.osaekomi;
  if (seconds >= ipponSeconds) return "ippon";
  if (seconds >= wazaAriSeconds) return "waza-ari";
  if (yukoSeconds !== null && seconds >= yukoSeconds) return "yuko";
  return null;
}

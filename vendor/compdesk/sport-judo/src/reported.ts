import { assess, type Side, type SideTally } from "./assess.js";
import type { EndMethod } from "./match/events.js";
import type { JudoRules } from "./rules.js";

/**
 * A final score from a timer that is not ours (ADR-0029): what stood on its board when the table
 * confirmed the match. There is no log behind it, so nothing here can be replayed.
 */
export type ReportedScore = {
  white: SideTally;
  blue: SideTally;
  /** Flags of the officials: more for one side is hantei, equal and not zero is a draw. */
  votes: Record<Side, number>;
  /** The match went to golden score. */
  goldenScore: boolean;
  /** Match time played in whole seconds, golden score included. */
  seconds: number;
};

export type ReportedError =
  /** The score uses something the rules do not have (yuko, hantei or a draw). */
  | "not-in-rules"
  /** Nothing decides the match before its time is up, and the time is not up. */
  | "not-over"
  /** The rules leave it to the officials: both have hansoku-make, or both ippon. */
  | "officials-decide"
  /** The votes name one side and the score the other. */
  | "votes-against-score"
  /** The time is up and the score is equal. */
  | "no-winner";

/**
 * Who won and how, from the score alone under one rule set. The winner is never taken from the
 * timer. Pure, and open: a program in the hall must come to the same answer without the internet.
 */
export function judgeReported(
  score: ReportedScore,
  rules: JudoRules,
): { ok: true; winner: Side | null; method: EndMethod } | { ok: false; error: ReportedError } {
  const { white, blue, votes } = score;
  if (!rules.scores.yuko && white.yuko + blue.yuko > 0) return { ok: false, error: "not-in-rules" };
  const voted: Side | null =
    votes.white > votes.blue ? "white" : votes.blue > votes.white ? "blue" : null;
  const a = assess({ white, blue }, score.goldenScore ? "golden-score" : "regular-time-up", rules);
  if (a.kind === "officials") return { ok: false, error: "officials-decide" };
  const outright =
    a.kind === "decided" &&
    (a.method === "ippon" ||
      a.method === "waza-ari-awasete-ippon" ||
      a.method === "hansoku-make" ||
      a.method === "golden-score");
  if (!outright && !score.goldenScore && score.seconds < rules.matchSeconds)
    return { ok: false, error: "not-over" };
  if (a.kind === "decided")
    return voted !== null && voted !== a.winner
      ? { ok: false, error: "votes-against-score" }
      : { ok: true, winner: a.winner, method: a.method };
  const allowed = (x: "hantei" | "draw") =>
    rules.fullTimeTie === x || rules.goldenScore.afterLimit === x;
  if (voted !== null)
    return allowed("hantei")
      ? { ok: true, winner: voted, method: "hantei" }
      : { ok: false, error: "not-in-rules" };
  if (votes.white > 0)
    return allowed("draw")
      ? { ok: true, winner: null, method: "draw" }
      : { ok: false, error: "not-in-rules" };
  return { ok: false, error: "no-winner" };
}

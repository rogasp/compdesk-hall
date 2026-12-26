import type { PackageRef } from "@compdesk/rules";
import type { Side, WinMethod } from "../assess.js";

// The judo match event log (S1.3, R3.6). Every event names the athlete by the DRAWN slot ("white" or
// "blue" from the draw), never by the colour on screen: "Swap colours" changes only the display, so
// replaying a log or undoing a swap can never move a score to the other athlete.

export type ScoreKind = "ippon" | "waza-ari" | "yuko";

/** Direct hansoku-make (IJF Art. 18): the athlete may continue in the competition, or is excluded. */
export type HansokuMakeKind = "may-continue" | "excluded";

/** How the operator ends a match. Hantei and draw are allowed only when the rule package has them. */
export type EndMethod = WinMethod | "fusen-gachi" | "kiken-gachi" | "hantei" | "draw";

/** What the operator records at the mat: every event but undo and correction. */
export type MatchAction =
  /** Hajime: the match clock starts. */
  | { type: "hajime" }
  /** Mate: the match clock stops, and a running osaekomi ends. */
  | { type: "mate" }
  /**
   * Osaekomi: the hold-down clock starts for the athlete holding. With `scores` (ADR-0011) the hold
   * gives its own score when it ends; without it (older logs) it only suggests one.
   */
  | { type: "osaekomi"; side: Side; scores?: true }
  /** Toketa: the hold is broken; the hold-down clock stops. */
  | { type: "toketa" }
  | { type: "score"; side: Side; score: ScoreKind }
  | { type: "shido"; side: Side }
  | { type: "hansoku-make"; side: Side; kind: HansokuMakeKind }
  /** The "−" correction: the referee cancelled an earlier score or penalty. */
  | { type: "remove"; side: Side; item: ScoreKind | "shido" | "hansoku-make" }
  | { type: "medical"; side: Side }
  /** Sets the clock of the current period while it is stopped (elapsed time, not remaining). */
  | { type: "clock-set"; elapsedMs: number }
  /** Starts the golden-score period after equal scores at full time. */
  | { type: "golden-score" }
  /** Swaps the display colours for this match (a forgotten judogi). Scores follow the athlete. */
  | { type: "swap-colours" }
  /** The operator's confirmed result. A match never ends by itself. `winner` is null only for a draw. */
  | { type: "end"; winner: Side | null; method: EndMethod };

/**
 * A correction after the fact (ADR-0010). The log stays append-only: the corrected entry stays,
 * and the match is computed from the log as corrected.
 * - `target` + `event`: entry `target` counts as `event` instead (at `at` when given).
 * - `target` + `event: null`: entry `target` no longer counts.
 * - `target: null` + `event` + `at`: a missed event counts as if recorded at `at`.
 * - `target: null` + `event: null` + `final`: the result's match time (elapsed ms of the period).
 */
export type Correction = {
  type: "correct";
  target: number | null;
  event: MatchAction | null;
  at?: number;
  final?: number;
  reason?: string;
};

export type JudoEvent =
  | MatchAction
  | Correction
  /** Takes back the operator's most recent action still in effect (`target` is its sequence number). */
  | { type: "undo"; target: number };

/**
 * One entry in a match log. `seq` starts at 1 with no gaps (the sync key, R3.6); `id` is a UUIDv7;
 * `at` is the device time in integer milliseconds and never goes backwards within a log.
 */
export type LogEntry = { seq: number; id: string; at: number; event: JudoEvent };

/** The log's header pins the exact rule package, so the same log always replays the same way. */
export type MatchHeader = { matchId: string; rules: PackageRef };

import { err, isUuidV7, ok, type Result } from "@compdesk/kernel";
import { canonicalJson, type JsonValue, type PackageRef } from "@compdesk/rules";
import {
  assess,
  ipponMethod,
  osaekomiScore,
  type Assessment,
  type Phase,
  type Side,
  type SideTally,
  type Tally,
} from "../assess.js";
import type { JudoRules } from "../rules.js";
import type {
  Correction,
  EndMethod,
  HansokuMakeKind,
  LogEntry,
  MatchAction,
  MatchHeader,
  ScoreKind,
} from "./events.js";

// The pure judo match engine (S1.3): the log is folded into a state. No clock is read here; time
// comes from each entry's `at` and from the `now` passed to `view`. A scoring osaekomi (ADR-0011)
// adds the score it reached when it ends, and ends by itself at the moment that score is ippon; an
// osaekomi from an older log only suggests its score.

type Clock = {
  /** Elapsed time of the current period when the clock last stopped (or started running). */
  elapsedMs: number;
  /** When the clock started running, or null while it is stopped. */
  runningSince: number | null;
};

export type JudoState = {
  period: "regular" | "golden-score";
  clock: Clock;
  /** The period's time ran out (set inside the fold, at the moment it happened). */
  timeUp: boolean;
  osaekomi: { side: Side; since: number; scores: boolean } | null;
  tally: Tally;
  hansokuMakeKind: Record<Side, HansokuMakeKind | null>;
  medical: Record<Side, number>;
  coloursSwapped: boolean;
  ended: { winner: Side | null; method: EndMethod } | null;
  /** The result's match time set by a correction (ADR-0010), elapsed ms of the period. */
  finalMs: number | null;
};

/** A match: its header, its log, the folded state and what an undo would restore. */
export type Match = {
  header: MatchHeader;
  entries: LogEntry[];
  state: JudoState;
  undoStack: { seq: number; before: JudoState }[];
};

export type RejectCode =
  | "rules-mismatch"
  | "bad-sequence"
  | "bad-id"
  | "duplicate-id"
  | "time-backwards"
  | "conflict"
  | "match-ended"
  | "clock-running"
  | "clock-stopped"
  | "time-up"
  | "osaekomi-running"
  | "no-osaekomi"
  | "not-in-rules"
  | "nothing-to-remove"
  | "already-given"
  | "out-of-range"
  | "not-at-time-up"
  | "not-tied"
  | "winner-required"
  | "nothing-to-undo"
  | "not-last-action"
  | "unknown-event"
  /** A correction names no entry, an entry not in effect, or an undo or a correction. */
  | "not-correctable"
  /** A correction's shape is wrong (for example a time after the correction itself). */
  | "bad-correction"
  /** The log as corrected cannot be folded; `failed` names the entry that fails. */
  | "correction-invalid"
  /** The final time can be set only once the match has ended. */
  | "not-ended";

/** Why an entry was refused; `failed` and `reason` explain a refused correction. */
export type Rejection = { seq: number; code: RejectCode; failed?: number; reason?: RejectCode };

const emptySide = (): SideTally => ({
  ippon: 0,
  wazaAri: 0,
  yuko: 0,
  shido: 0,
  hansokuMake: false,
});

function initialState(): JudoState {
  return {
    period: "regular",
    clock: { elapsedMs: 0, runningSince: null },
    timeUp: false,
    osaekomi: null,
    tally: { white: emptySide(), blue: emptySide() },
    hansokuMakeKind: { white: null, blue: null },
    medical: { white: 0, blue: 0 },
    coloursSwapped: false,
    ended: null,
    finalMs: null,
  };
}

const sameRef = (a: PackageRef, b: PackageRef) =>
  a.id === b.id && a.version === b.version && a.checksum === b.checksum;

/** Starts an empty match. `ref` is the package the rules were resolved from; it must be the header's. */
export function startMatch(header: MatchHeader, ref: PackageRef): Result<Match, Rejection> {
  if (!sameRef(header.rules, ref)) return err({ seq: 0, code: "rules-mismatch" });
  return ok({ header, entries: [], state: initialState(), undoStack: [] });
}

/** The period's length in ms, or null when it has no limit. */
function limitMs(state: JudoState, rules: JudoRules): number | null {
  if (state.period === "regular") return rules.matchSeconds * 1000;
  return rules.goldenScore.limitSeconds === null ? null : rules.goldenScore.limitSeconds * 1000;
}

function elapsedAt(clock: Clock, t: number): number {
  return clock.runningSince === null ? clock.elapsedMs : clock.elapsedMs + (t - clock.runningSince);
}

/** Stops the clock at `t`, never past the period's limit (an Art. 8.4 extension runs past it). */
function stopClock(clock: Clock, t: number, limit: number | null): Clock {
  const elapsed = elapsedAt(clock, t);
  return { elapsedMs: limit === null ? elapsed : Math.min(elapsed, limit), runningSince: null };
}

/**
 * Moves the state forward to time `t`: if the period's time ran out before `t`, the clock stops at
 * the limit. In regular time a running osaekomi extends the match until it ends (IJF Art. 8.4);
 * golden score is not extended.
 */
function advance(state0: JudoState, t: number, rules: JudoRules): JudoState {
  let state = state0;
  // A scoring hold that reaches ippon (or, in golden score with the IJF rule, its first score)
  // ends by itself at that moment (ADR-0011), unless golden score's time ran out first.
  const end = holdEnd(state, rules);
  if (end !== null && end <= t && state.clock.runningSince !== null) {
    const goldenLimit = state.period === "golden-score" ? limitMs(state, rules) : null;
    const limitAt = goldenLimit === null ? null : t - (elapsedAt(state.clock, t) - goldenLimit);
    if (limitAt === null || end <= limitAt) state = endOsaekomi(state, end, rules);
  }
  const limit = limitMs(state, rules);
  if (limit === null || state.clock.runningSince === null || state.timeUp) return state;
  if (elapsedAt(state.clock, t) < limit) return state;
  if (state.osaekomi && state.period === "regular") return state;
  return {
    ...state,
    clock: { elapsedMs: limit, runningSince: null },
    timeUp: true,
    osaekomi: null,
  };
}

/** The score a hold has reached after `ms`. */
function reached(ms: number, rules: JudoRules) {
  return osaekomiScore(Math.floor(ms / 1000), rules);
}

/**
 * When a scoring hold ends by itself: the first threshold whose score gives the holder ippon, or in
 * golden score with the IJF rule the first threshold (it decides the contest). Null for no hold or
 * a hold from an older log.
 */
function holdEnd(state: JudoState, rules: JudoRules): number | null {
  const hold = state.osaekomi;
  if (!hold?.scores) return null;
  const { yukoSeconds, wazaAriSeconds, ipponSeconds } = rules.osaekomi;
  const steps: [number | null, ScoreKind][] = [
    [rules.scores.yuko ? yukoSeconds : null, "yuko"],
    [wazaAriSeconds, "waza-ari"],
    [ipponSeconds, "ippon"],
  ];
  const golden = state.period === "golden-score" && rules.goldenScore.osaekomiEndsAtFirstThreshold;
  for (const [seconds, kind] of steps) {
    if (seconds === null) continue;
    const after = {
      ...state.tally[hold.side],
      [field[kind]]: state.tally[hold.side][field[kind]] + 1,
    };
    if (golden || ipponMethod(after, rules) !== null) return hold.since + seconds * 1000;
  }
  return null;
}

/**
 * Ends a running osaekomi at `t`. A scoring hold adds the score it reached; if that is ippon and
 * the package says so, the clock stops there. In an extension past the time limit (Art. 8.4)
 * time-up follows.
 */
function endOsaekomi(state0: JudoState, t: number, rules: JudoRules): JudoState {
  let state = state0;
  const hold = state.osaekomi;
  const kind = hold?.scores ? reached(t - hold.since, rules) : null;
  if (hold && kind && (kind !== "yuko" || rules.scores.yuko)) {
    const key = field[kind];
    state = withSide(state, hold.side, (x) => ({ ...x, [key]: x[key] + 1 }));
    if (ipponMethod(state.tally[hold.side], rules) !== null && rules.ipponStopsClock)
      return stopIfRunning({ ...state, osaekomi: null }, t, rules);
  }
  const limit = limitMs(state, rules);
  const extended =
    state.period === "regular" &&
    limit !== null &&
    elapsedAt(state.clock, t) >= limit &&
    state.clock.runningSince !== null;
  if (extended)
    return {
      ...state,
      osaekomi: null,
      clock: { elapsedMs: limit, runningSince: null },
      timeUp: true,
    };
  return { ...state, osaekomi: null };
}

function stopIfRunning(state: JudoState, t: number, rules: JudoRules): JudoState {
  if (state.clock.runningSince === null) return state;
  return { ...state, clock: stopClock(state.clock, t, limitMs(state, rules)) };
}

const field = { ippon: "ippon", "waza-ari": "wazaAri", yuko: "yuko" } as const;

function withSide(state: JudoState, side: Side, change: (t: SideTally) => SideTally): JudoState {
  return { ...state, tally: { ...state.tally, [side]: change(state.tally[side]) } };
}

function endAllowed(
  event: { winner: Side | null; method: EndMethod },
  rules: JudoRules,
): RejectCode | null {
  const hantei = rules.fullTimeTie === "hantei" || rules.goldenScore.afterLimit === "hantei";
  const draw = rules.fullTimeTie === "draw" || rules.goldenScore.afterLimit === "draw";
  if (event.method === "hantei" && !hantei) return "not-in-rules";
  if (event.method === "draw")
    return !draw ? "not-in-rules" : event.winner === null ? null : "out-of-range";
  return event.winner === null ? "winner-required" : null;
}

/** Applies one domain event at time `t` (already advanced). Returns the new state or a code. */
function applyEvent(
  s: JudoState,
  e: MatchAction,
  t: number,
  rules: JudoRules,
): JudoState | RejectCode {
  if (s.ended) return "match-ended"; // undo and corrections are handled in append
  const running = s.clock.runningSince !== null;
  switch (e.type) {
    case "hajime":
      if (running) return "clock-running";
      if (s.timeUp) return "time-up";
      return { ...s, clock: { ...s.clock, runningSince: t } };
    case "mate":
      if (!running) return "clock-stopped";
      return stopIfRunning(endOsaekomi(s, t, rules), t, rules);
    case "osaekomi":
      if (!running) return "clock-stopped";
      if (s.osaekomi) return "osaekomi-running";
      return { ...s, osaekomi: { side: e.side, since: t, scores: e.scores === true } };
    case "toketa":
      if (!s.osaekomi) return "no-osaekomi";
      return endOsaekomi(s, t, rules);
    case "score": {
      if (e.score === "yuko" && !rules.scores.yuko) return "not-in-rules";
      const key = field[e.score];
      let next = withSide(s, e.side, (x) => ({ ...x, [key]: x[key] + 1 }));
      // In an Art. 8.4 extension any score ends the osaekomi; otherwise only ippon or equivalent does.
      const ippon = ipponMethod(next.tally[e.side], rules) !== null;
      const limit = limitMs(s, rules);
      const extended = s.period === "regular" && limit !== null && elapsedAt(s.clock, t) >= limit;
      // The operator's score replaces what the hold itself would have given.
      if (next.osaekomi && (ippon || extended))
        next = endOsaekomi({ ...next, osaekomi: { ...next.osaekomi, scores: false } }, t, rules);
      // "Ippon stops the clock" is decided here, at the moment of the score: a later "−" removal of
      // the ippon does not restart a clock the referee already stopped.
      if (ippon && rules.ipponStopsClock)
        next = stopIfRunning({ ...next, osaekomi: null }, t, rules);
      return next;
    }
    case "shido":
      return withSide(s, e.side, (x) => ({ ...x, shido: x.shido + 1 }));
    case "hansoku-make":
      if (s.tally[e.side].hansokuMake) return "already-given";
      return {
        ...withSide(s, e.side, (x) => ({ ...x, hansokuMake: true })),
        hansokuMakeKind: { ...s.hansokuMakeKind, [e.side]: e.kind },
      };
    case "remove": {
      const x = s.tally[e.side];
      if (e.item === "hansoku-make") {
        if (!x.hansokuMake) return "nothing-to-remove";
        return {
          ...withSide(s, e.side, (y) => ({ ...y, hansokuMake: false })),
          hansokuMakeKind: { ...s.hansokuMakeKind, [e.side]: null },
        };
      }
      const key = e.item === "shido" ? "shido" : field[e.item];
      if (x[key] === 0) return "nothing-to-remove";
      return withSide(s, e.side, (y) => ({ ...y, [key]: y[key] - 1 }));
    }
    case "medical":
      return { ...s, medical: { ...s.medical, [e.side]: s.medical[e.side] + 1 } };
    case "clock-set": {
      if (running) return "clock-running";
      const limit = limitMs(s, rules);
      if (
        !Number.isInteger(e.elapsedMs) ||
        e.elapsedMs < 0 ||
        (limit !== null && e.elapsedMs > limit)
      ) {
        return "out-of-range";
      }
      return {
        ...s,
        clock: { elapsedMs: e.elapsedMs, runningSince: null },
        timeUp: limit !== null && e.elapsedMs === limit,
      };
    }
    case "golden-score": {
      if (s.period !== "regular" || !s.timeUp) return "not-at-time-up";
      const a = assess(s.tally, "regular-time-up", rules);
      if (a.kind !== "continue" || a.next !== "golden-score") return "not-tied";
      return {
        ...s,
        period: "golden-score",
        clock: { elapsedMs: 0, runningSince: null },
        timeUp: false,
      };
    }
    case "swap-colours":
      return { ...s, coloursSwapped: !s.coloursSwapped };
    case "end": {
      const problem = endAllowed(e, rules);
      if (problem) return problem;
      return {
        ...stopIfRunning({ ...s, osaekomi: null }, t, rules),
        ended: { winner: e.winner, method: e.method },
      };
    }
    default:
      // A log written by a newer build: refuse rather than guess (ADR-0010).
      return "unknown-event";
  }
}

/**
 * A mate or toketa that a correction made pointless (the clock had already stopped, or no hold was
 * running) carries no information: the corrected fold skips it rather than refuse the correction.
 */
const moot = (event: MatchAction, code: RejectCode) =>
  (event.type === "mate" && code === "clock-stopped") ||
  (event.type === "toketa" && code === "no-osaekomi");

/** One entry of the log as corrected: what counts, when, and which entry it came from. */
type Effective = { seq: number; order: number; at: number; event: MatchAction };

/**
 * The log as corrected (ADR-0010): undone entries and their undo are left out, the corrections
 * still in effect are applied in log order (a later one wins), and the result is in time order.
 */
export function effectiveLog(entries: readonly LogEntry[]): {
  items: Effective[];
  finalMs: number | null;
} {
  const undone = new Set<number>();
  for (const e of entries) if (e.event.type === "undo") undone.add(e.event.target);
  const live = entries.filter((e) => e.event.type !== "undo" && !undone.has(e.seq));
  const changed = new Map<number, { event: MatchAction | null; at: number }>();
  const added: Effective[] = [];
  let finalMs: number | null = null;
  for (const e of live) {
    const c = e.event;
    if (c.type !== "correct") continue;
    if (c.target === null && c.event === null) finalMs = c.final ?? null;
    else if (c.target === null && c.event)
      added.push({ seq: e.seq, order: e.seq, at: c.at ?? e.at, event: c.event });
    else if (c.target !== null) {
      const original = entries.find((x) => x.seq === c.target);
      const before = changed.get(c.target);
      changed.set(c.target, { event: c.event, at: c.at ?? before?.at ?? original?.at ?? e.at });
    }
  }
  const items: Effective[] = [...added];
  for (const e of live) {
    if (e.event.type === "correct" || e.event.type === "undo") continue;
    const c = changed.get(e.seq);
    if (c && c.event === null) continue;
    items.push({ seq: e.seq, order: e.seq, at: c?.at ?? e.at, event: c?.event ?? e.event });
  }
  // Time order; at the same moment, recorded order (an added event after the entries before it).
  items.sort((a, b) => a.at - b.at || a.order - b.order);
  return { items, finalMs };
}

/** Folds the log as corrected from the start, or names the entry that cannot be applied. */
function foldEffective(
  entries: readonly LogEntry[],
  rules: JudoRules,
): JudoState | { failed: number; code: RejectCode } {
  const { items, finalMs } = effectiveLog(entries);
  let state = initialState();
  for (const item of items) {
    const next = applyEvent(advance(state, item.at, rules), item.event, item.at, rules);
    if (typeof next === "string" && moot(item.event, next)) continue;
    if (typeof next === "string") return { failed: item.seq, code: next };
    state = next;
  }
  return { ...state, finalMs };
}

/**
 * What the clock showed at device time `at` in the log as corrected (for the log view and its
 * editor): regular time counts down, golden score counts up.
 */
export function clockAt(
  entries: readonly LogEntry[],
  rules: JudoRules,
  at: number,
): { clockMs: number; period: JudoState["period"] } {
  let state = initialState();
  for (const item of effectiveLog(entries).items) {
    if (item.at > at) break;
    const next = applyEvent(advance(state, item.at, rules), item.event, item.at, rules);
    if (typeof next === "string" && moot(item.event, next)) continue;
    if (typeof next === "string") break;
    state = next;
  }
  const s = state.ended ? state : advance(state, at, rules);
  const limit = limitMs(s, rules);
  const elapsed = Math.min(elapsedAt(s.clock, at), limit ?? Number.POSITIVE_INFINITY);
  return { clockMs: s.period === "regular" ? (limit ?? 0) - elapsed : elapsed, period: s.period };
}

/** Checks a correction's shape against the log it is added to. */
function correctionProblem(match: Match, entry: LogEntry, c: Correction): RejectCode | null {
  if (c.at !== undefined && (!Number.isInteger(c.at) || c.at < 0 || c.at > entry.at))
    return "bad-correction";
  if (c.target === null) {
    if (c.event === null) {
      if (c.final === undefined || !Number.isInteger(c.final) || c.final < 0)
        return "bad-correction";
      return match.state.ended ? null : "not-ended";
    }
    return c.at === undefined || c.final !== undefined ? "bad-correction" : null;
  }
  if (c.final !== undefined) return "bad-correction";
  const target = match.entries.find((x) => x.seq === c.target);
  if (!target || target.event.type === "undo" || target.event.type === "correct")
    return "not-correctable";
  const undone = match.entries.some((x) => x.event.type === "undo" && x.event.target === c.target);
  return undone ? "not-correctable" : null;
}

/**
 * Appends one entry. An exact copy of an entry already in the log is a no-op (replays are
 * idempotent); a different entry with a used sequence number is a conflict, and the caller keeps
 * both logs for a person to resolve (R3.6).
 */
export function append(match: Match, entry: LogEntry, rules: JudoRules): Result<Match, Rejection> {
  const reject = (code: RejectCode) => err({ seq: entry.seq, code });
  const existing = match.entries[entry.seq - 1];
  if (existing && entry.seq >= 1) {
    const same =
      canonicalJson(existing as unknown as JsonValue) ===
      canonicalJson(entry as unknown as JsonValue);
    return same ? ok(match) : reject("conflict");
  }
  const last = match.entries.at(-1);
  if (entry.seq !== (last?.seq ?? 0) + 1) return reject("bad-sequence");
  if (!isUuidV7(entry.id)) return reject("bad-id");
  if (match.entries.some((x) => x.id === entry.id)) return reject("duplicate-id");
  if (!Number.isInteger(entry.at) || (last && entry.at < last.at)) return reject("time-backwards");

  const entries = [...match.entries, entry];
  if (entry.event.type === "undo") {
    const top = match.undoStack.at(-1);
    if (!top) return reject("nothing-to-undo");
    if (top.seq !== entry.event.target) return reject("not-last-action");
    return ok({ ...match, entries, state: top.before, undoStack: match.undoStack.slice(0, -1) });
  }

  if (entry.event.type === "correct") {
    const problem = correctionProblem(match, entry, entry.event);
    if (problem) return reject(problem);
    const folded = foldEffective(entries, rules);
    if ("failed" in folded)
      return err({
        seq: entry.seq,
        code: "correction-invalid",
        failed: folded.failed,
        reason: folded.code,
      });
    // A correction is undone like any action: the state before it comes back.
    return ok({
      ...match,
      entries,
      state: folded,
      undoStack: [...match.undoStack, { seq: entry.seq, before: match.state }],
    });
  }

  const next = applyEvent(advance(match.state, entry.at, rules), entry.event, entry.at, rules);
  if (typeof next === "string") return reject(next);
  return ok({
    ...match,
    entries,
    state: next,
    undoStack: [...match.undoStack, { seq: entry.seq, before: match.state }],
  });
}

/** Rebuilds a match from its header and log. Deterministic: the same input always gives the same match. */
export function replay(
  header: MatchHeader,
  entries: readonly LogEntry[],
  rules: JudoRules,
  ref: PackageRef,
): Result<Match, Rejection> {
  const started = startMatch(header, ref);
  if (!started.ok) return started;
  let match = started.value;
  for (const entry of entries) {
    const next = append(match, entry, rules);
    if (!next.ok) return next;
    match = next.value;
  }
  return ok(match);
}

/** What the boards show at time `now`. */
export type MatchView = {
  period: JudoState["period"];
  phase: Phase;
  running: boolean;
  /** Regular time counts down; golden score counts up. Whole milliseconds. */
  clockMs: number;
  osaekomi: {
    side: Side;
    elapsedMs: number;
    /**
     * The score this hold has reached. For a scoring hold (ADR-0011) it is added when the hold ends
     * and is shown blinking until then; for a hold from an older log it is only a suggestion.
     */
    reached: "yuko" | "waza-ari" | "ippon" | null;
    /** The hold gives its own score (ADR-0011). */
    scores: boolean;
    /** In golden score with the IJF rule, reaching the first score ends the contest (Art. 13.4 d). */
    endsContest: boolean;
  } | null;
  tally: Tally;
  medical: Record<Side, number>;
  /** The display colour of each drawn slot (swapped for this match if the operator swapped). */
  colourOf: Record<Side, Side>;
  assessment: Assessment;
  ended: JudoState["ended"];
};

/** The board at time `now` (never earlier than the last entry). */
export function view(match: Match, now: number, rules: JudoRules): MatchView {
  const last = match.entries.at(-1);
  const t = Math.max(now, last?.at ?? now);
  const s = match.state.ended ? match.state : advance(match.state, t, rules);
  const limit = limitMs(s, rules);
  // A corrected final time (ADR-0010) is what the result shows.
  const elapsed =
    s.ended && s.finalMs !== null
      ? s.finalMs
      : Math.min(elapsedAt(s.clock, t), limit ?? Number.POSITIVE_INFINITY);
  const phase: Phase =
    s.period === "regular"
      ? s.timeUp
        ? "regular-time-up"
        : "regular"
      : s.timeUp
        ? "golden-score-time-up"
        : "golden-score";

  let osaekomi: MatchView["osaekomi"] = null;
  if (s.osaekomi) {
    const ms = t - s.osaekomi.since;
    const score = reached(ms, rules);
    osaekomi = {
      side: s.osaekomi.side,
      elapsedMs: ms,
      reached: score,
      scores: s.osaekomi.scores,
      endsContest:
        s.period === "golden-score" &&
        rules.goldenScore.osaekomiEndsAtFirstThreshold &&
        score !== null,
    };
  }

  return {
    period: s.period,
    phase,
    running: s.clock.runningSince !== null,
    clockMs: s.period === "regular" ? (limit ?? 0) - elapsed : elapsed,
    osaekomi,
    tally: s.tally,
    medical: s.medical,
    colourOf: s.coloursSwapped
      ? { white: "blue", blue: "white" }
      : { white: "white", blue: "blue" },
    assessment: assess(s.tally, phase, rules),
    ended: s.ended,
  };
}

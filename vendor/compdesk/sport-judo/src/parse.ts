import { err, type Result } from "@compdesk/kernel";
import { leafPaths, type JsonValue } from "@compdesk/rules";
import { validateJudoRules, type JudoRuleError, type JudoRules } from "./rules.js";

type Kind =
  | "integer"
  | "boolean"
  | "integer-or-null"
  | { enum: readonly (string | null)[] }
  | { list: readonly string[] };

// The expected shape of every leaf. Enums list their allowed strings; "or-null" allows null.
const SHAPE: Record<string, Kind> = {
  "scores.yuko": "boolean",
  "scores.wazaAriForIppon": "integer-or-null",
  matchSeconds: "integer",
  ipponStopsClock: "boolean",
  "osaekomi.yukoSeconds": "integer-or-null",
  "osaekomi.wazaAriSeconds": "integer",
  "osaekomi.ipponSeconds": "integer",
  "shido.hansokuMakeAt": "integer",
  "shido.decidesAtFullTime": "boolean",
  "shido.decidesInGoldenScore": "boolean",
  fullTimeTie: { enum: ["golden-score", "hantei", "draw"] },
  "goldenScore.limitSeconds": "integer-or-null",
  "goldenScore.osaekomiEndsAtFirstThreshold": "boolean",
  "goldenScore.afterLimit": { enum: ["hantei", "draw", null] },
  "medical.treatmentsAllowed": "integer-or-null",
  "medical.timerSeconds": "integer-or-null",
  restrictedTechniques: { list: ["shime-waza", "kansetsu-waza"] },
  fusenCountdownSeconds: "integer-or-null",
};

const at = (value: JsonValue, path: string): JsonValue | undefined => {
  let current: JsonValue | undefined = value;
  for (const key of path.split(".")) {
    if (typeof current !== "object" || current === null || Array.isArray(current)) return undefined;
    current = current[key];
  }
  return current;
};

function fits(v: JsonValue | undefined, kind: Kind): boolean {
  if (kind === "integer") return Number.isInteger(v);
  if (kind === "boolean") return typeof v === "boolean";
  if (kind === "integer-or-null") return v === null || Number.isInteger(v);
  if ("enum" in kind) return kind.enum.includes(v as string | null);
  return Array.isArray(v) && v.every((x) => typeof x === "string" && kind.list.includes(x));
}

export type ShapeError = { code: "wrong-type" | "unknown-field"; field: string };

/**
 * Reads resolved rule data (JSON) as judo rules: checks that every field exists with the right type,
 * rejects fields it does not know, then runs the rule checks. Errors are codes that name the field.
 */
export function parseJudoRules(json: JsonValue): Result<JudoRules, (JudoRuleError | ShapeError)[]> {
  const shapeErrors: ShapeError[] = [
    ...Object.entries(SHAPE)
      .filter(([path, kind]) => !fits(at(json, path), kind))
      .map(([field]) => ({ code: "wrong-type" as const, field })),
    // A misspelled key in a derived package would otherwise be ignored while the parent's value
    // silently applied, and the diff would still show it as a change.
    ...leafPaths(json)
      .filter((path) => !(path in SHAPE))
      .map((field) => ({ code: "unknown-field" as const, field })),
  ];
  if (shapeErrors.length > 0) return err(shapeErrors);
  return validateJudoRules(json as unknown as JudoRules);
}

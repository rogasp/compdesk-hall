import { err, ok, type Result } from "@compdesk/kernel";
import { canonicalJson, getPath, leafPaths, mergeValues, type JsonValue } from "./canonical.js";
import { sha256Hex } from "./sha256.js";

/**
 * How sure we are of a value (ADR-0005):
 * - `verified`: compared with the text of the cited document.
 * - `unverified`: the source is named but the value has not been compared with its text.
 * - `organiser-decision`: chosen by an organiser or federation where the rule text says nothing.
 * - `deviation`: deliberately breaks the rule text that applies. A value differing from the parent
 *   because its own source says so is `verified`; the difference shows in the diff.
 * (ADR-0005 amendment, 2026-12-10.)
 */
export type SourceStatus = "verified" | "unverified" | "organiser-decision" | "deviation";

/** Where one value comes from. `article` and `page` refer to the document; `note` explains a reading. */
export type ValueSource = {
  document: string;
  version: string;
  article?: string;
  page?: number;
  status: SourceStatus;
  note?: string;
};

/** A reference to an exact parent package. */
export type PackageRef = { id: string; version: string; checksum: string };

/**
 * A rule package. Immutable once published: any change is a new version with a new checksum.
 * `values` holds only what this package sets; a child package sets only what differs from its parent.
 * `sources` has one entry per leaf path in `values` (arrays count as one leaf).
 */
export type RulePackage = {
  id: string;
  version: string;
  sport: string;
  title: string;
  extends: PackageRef | null;
  values: JsonValue;
  sources: Record<string, ValueSource>;
  checksum: string;
};

export type Unsealed = Omit<RulePackage, "checksum">;

export type PackageErrorCode =
  | "bad-id"
  | "bad-version"
  | "missing-source"
  | "source-without-value"
  | "bad-checksum"
  | "parent-not-found"
  | "parent-checksum-mismatch"
  | "sport-mismatch"
  | "inheritance-cycle"
  | "invalid-values";

export type PackageError = { code: PackageErrorCode; detail?: string };

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** The checksum of a package: SHA-256 of the canonical JSON of everything except the checksum. */
export function checksumOf(pkg: Unsealed): string {
  const body: JsonValue = {
    id: pkg.id,
    version: pkg.version,
    sport: pkg.sport,
    title: pkg.title,
    extends: pkg.extends,
    values: pkg.values,
    sources: pkg.sources as unknown as JsonValue,
  };
  return sha256Hex(canonicalJson(body));
}

/** Adds the checksum. Used when a package is published. */
export function seal(pkg: Unsealed): RulePackage {
  return { ...pkg, checksum: checksumOf(pkg) };
}

/** Checks the envelope of one package on its own: id, version, checksum and one source per value. */
export function checkPackage(pkg: RulePackage): PackageError[] {
  const errors: PackageError[] = [];
  if (!ID.test(pkg.id)) errors.push({ code: "bad-id", detail: pkg.id });
  if (!SEMVER.test(pkg.version)) errors.push({ code: "bad-version", detail: pkg.version });
  const paths = leafPaths(pkg.values);
  for (const p of paths)
    if (!(p in pkg.sources)) errors.push({ code: "missing-source", detail: p });
  for (const p of Object.keys(pkg.sources).sort()) {
    if (getPath(pkg.values, p) === undefined || !paths.includes(p)) {
      errors.push({ code: "source-without-value", detail: p });
    }
  }
  if (checksumOf(pkg) !== pkg.checksum) errors.push({ code: "bad-checksum", detail: pkg.checksum });
  return errors;
}

/** A value that differs from the parent, for the "diff against the parent" view (R5.3). */
export type ValueDiff = {
  path: string;
  parent: JsonValue | undefined;
  value: JsonValue;
  source: ValueSource;
};

/** The effective rule values of a package, with its chain and its own differences from its parent. */
export type Resolved<T> = {
  values: T;
  chain: PackageRef[];
  diff: ValueDiff[];
  sources: Record<string, ValueSource & { from: string }>;
};

export type PackageLookup = (id: string, version: string) => RulePackage | undefined;

/**
 * Resolves a package against its parents: checks every package in the chain, merges the values
 * from the root down, and validates the result with the sport module's validator.
 */
export function resolvePackage<T>(
  pkg: RulePackage,
  lookup: PackageLookup,
  validate: (values: JsonValue) => Result<T, unknown[]>,
): Result<Resolved<T>, PackageError[]> {
  const chain: RulePackage[] = [];
  const seen = new Set<string>();
  let current: RulePackage | undefined = pkg;
  while (current) {
    const key = `${current.id}@${current.version}`;
    seen.add(key);
    const own = checkPackage(current);
    if (own.length > 0) return err(own.map((e) => ({ ...e, detail: `${key}: ${e.detail ?? ""}` })));
    chain.unshift(current);
    const ref: PackageRef | null = current.extends;
    if (!ref) break;
    const parent = lookup(ref.id, ref.version);
    if (!parent) return err([{ code: "parent-not-found", detail: `${ref.id}@${ref.version}` }]);
    // Checksummed references make a real cycle near impossible; this guards a broken lookup.
    if (seen.has(`${parent.id}@${parent.version}`)) {
      return err([{ code: "inheritance-cycle", detail: `${parent.id}@${parent.version}` }]);
    }
    if (parent.checksum !== ref.checksum) {
      return err([{ code: "parent-checksum-mismatch", detail: `${ref.id}@${ref.version}` }]);
    }
    if (parent.sport !== current.sport)
      return err([{ code: "sport-mismatch", detail: `${ref.id}@${ref.version}` }]);
    current = parent;
  }

  let merged: JsonValue = {};
  let parentValues: JsonValue = {};
  const sources: Record<string, ValueSource & { from: string }> = {};
  for (const p of chain) {
    parentValues = merged;
    merged = mergeValues(merged, p.values);
    for (const [path, s] of Object.entries(p.sources))
      sources[path] = { ...s, from: `${p.id}@${p.version}` };
  }

  const checked = validate(merged);
  if (!checked.ok) {
    return err(
      checked.error.map((e) => ({ code: "invalid-values" as const, detail: JSON.stringify(e) })),
    );
  }

  const diff: ValueDiff[] = pkg.extends
    ? leafPaths(pkg.values)
        .filter(
          (path) =>
            canonicalJson(getPath(parentValues, path) ?? null) !==
            canonicalJson(getPath(pkg.values, path) ?? null),
        )
        .map((path) => ({
          path,
          parent: getPath(parentValues, path),
          value: getPath(pkg.values, path) as JsonValue,
          source: pkg.sources[path] as ValueSource,
        }))
    : [];

  return ok({
    values: checked.value,
    chain: chain.map((p) => ({ id: p.id, version: p.version, checksum: p.checksum })),
    diff,
    sources,
  });
}

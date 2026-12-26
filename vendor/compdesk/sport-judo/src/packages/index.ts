import { resolvePackage, type PackageLookup, type RulePackage } from "@compdesk/rules";
import { parseJudoRules } from "../parse.js";
import { IJF_SOR } from "./ijf-sor.js";
import { matchTimePackage, readMatchTimeName } from "./match-time.js";
import { SE_TB_U13 } from "./se-tb-u13.js";

/** Every judo rule package shipped with the module. */
export const JUDO_PACKAGES: readonly RulePackage[] = [IJF_SOR, SE_TB_U13];

const shipped: PackageLookup = (id, version) =>
  JUDO_PACKAGES.find((p) => p.id === id && p.version === version);

const made = new Map<string, RulePackage>();

/** The shipped package with another match time (S2.43), or undefined when there is no such base. */
export function judoPackageWithTime(
  id: string,
  version: string,
  seconds: number,
): RulePackage | undefined {
  const key = `${id}@${version}/${String(seconds)}`;
  const had = made.get(key);
  if (had !== undefined) return had;
  const base = shipped(id, version);
  if (base === undefined) return undefined;
  const resolved = resolvePackage(base, shipped, parseJudoRules);
  if (!resolved.ok) return undefined;
  const pkg = matchTimePackage(base, resolved.value.values.matchSeconds, seconds);
  made.set(key, pkg);
  return pkg;
}

/** Finds a shipped package by id and exact version, also with another match time in its name. */
export const lookupJudoPackage: PackageLookup = (id, version) => {
  const found = shipped(id, version);
  if (found !== undefined) return found;
  const name = readMatchTimeName(id);
  if (name === null) return undefined;
  const pkg = judoPackageWithTime(name.base, version, name.seconds);
  // "ijf-sor-240s" is ijf-sor itself, which has one name only.
  return pkg?.id === id ? pkg : undefined;
};

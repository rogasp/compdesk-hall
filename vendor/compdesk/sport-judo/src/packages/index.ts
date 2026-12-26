import type { PackageLookup, RulePackage } from "@compdesk/rules";
import { IJF_SOR } from "./ijf-sor.js";
import { SE_TB_U13 } from "./se-tb-u13.js";

/** Every judo rule package shipped with the module. */
export const JUDO_PACKAGES: readonly RulePackage[] = [IJF_SOR, SE_TB_U13];

/** Finds a shipped package by id and exact version. */
export const lookupJudoPackage: PackageLookup = (id, version) =>
  JUDO_PACKAGES.find((p) => p.id === id && p.version === version);

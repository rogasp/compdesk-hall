export { IJF_REFEREEING_RULES_2026, type IjfArticle } from "./source.js";
export { JUDO_CAPABILITIES, judoCapabilityIds, type JudoCapability } from "./capabilities.js";
export {
  validateJudoRules,
  capabilitiesUsed,
  type JudoRules,
  type JudoRuleError,
  type JudoRuleErrorCode,
  type RestrictedTechniqueGroup,
} from "./rules.js";
export {
  assess,
  compareScores,
  osaekomiScore,
  type Assessment,
  type Phase,
  type Side,
  type SideTally,
  type Tally,
  type WinMethod,
} from "./assess.js";
export { judgeReported, type ReportedError, type ReportedScore } from "./reported.js";
export { parseJudoRules, type ShapeError } from "./parse.js";
export { IJF_SOR } from "./packages/ijf-sor.js";
export { SE_TB_U13 } from "./packages/se-tb-u13.js";
export { JUDO_PACKAGES, judoPackageWithTime, lookupJudoPackage } from "./packages/index.js";
export {
  startMatch,
  append,
  replay,
  effectiveLog,
  clockAt,
  view,
  type Match,
  type JudoState,
  type MatchView,
  type Rejection,
  type RejectCode,
} from "./match/engine.js";
export type {
  JudoEvent,
  MatchAction,
  Correction,
  LogEntry,
  MatchHeader,
  ScoreKind,
  HansokuMakeKind,
  EndMethod,
} from "./match/events.js";
export {
  exportMatchLog,
  importMatchLog,
  MATCH_LOG_FORMAT,
  MATCH_LOG_FORMAT_2,
  MATCH_LOG_FORMAT_3,
  type MatchLogFile,
  type ImportErrorCode,
} from "./match/file.js";
export {
  CATEGORY_TABLES,
  IJF_SOR_2026,
  SE_TB_2026,
  limitKg,
  lookupCategoryTable,
  type AgeClass,
  type AgeClassUp,
  type CategoryTable,
  type Sex as CategorySex,
  type WeightLimit,
} from "./categories/tables.js";

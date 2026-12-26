import type { RulePackage, ValueSource } from "@compdesk/rules";
import { IJF_SOR } from "./ijf-sor.js";

// A simplified Swedish U13 package (S1.4, Roger 2026-12-10, plan P3). It is derived from the IJF
// package and sets only what the Swedish federation's public competition rules change for U13;
// every other value is inherited from IJF (TB 1.2 point 6 refers to the IJF competition rules).
// "Simplified": weight classes, rest times and other non-match rules are not part of JudoRules.
// Each value was compared with the original PDF; pages are PDF pages. See
// docs/research/s1.4-u13-package.md.
//
// Immutable once published: any change is a new version. After a change, bump the version; the
// package test then fails and prints the new checksum to paste below.

const TB = (article: string, page: number, note: string): ValueSource => ({
  document: "Svenska Judoförbundet, Tävlingsbestämmelser (TB) för Shiai",
  version: "2026:1.1 (valid from 2026-03-20)",
  article,
  page,
  status: "verified",
  note,
});

export const SE_TB_U13: RulePackage = {
  id: "se-tb-u13",
  version: "1.0.0",
  sport: "judo",
  title: "Swedish U13 (simplified), TB 2026:1.1",
  extends: { id: IJF_SOR.id, version: IJF_SOR.version, checksum: IJF_SOR.checksum },
  values: {
    matchSeconds: 180,
    restrictedTechniques: ["kansetsu-waza", "shime-waza"],
    goldenScore: { osaekomiEndsAtFirstThreshold: false },
  },
  sources: {
    matchSeconds: TB("17.4", 30, "Boys and girls U13: 3 minutes plus golden score if needed."),
    restrictedTechniques: TB(
      "21.1",
      37,
      "Besides the techniques the IJF rules forbid, kansetsu-waza and shime-waza are forbidden and give direct hansoku-make; the athlete may not continue in the competition and gets no medal.",
    ),
    "goldenScore.osaekomiEndsAtFirstThreshold": TB(
      "16.4",
      26,
      "An osaekomi in golden score shall be allowed to run its time. Read as: it does not end at the first score (IJF Art. 13.4 d does not apply). The rest of the sentence (golden-score time ending before ippon) does not matter for U13, whose golden score has no limit.",
    ),
  },
  checksum: "82bc7cce21a594a760b05393a40255cdc32b333fca1741054648bdcb75805647",
};

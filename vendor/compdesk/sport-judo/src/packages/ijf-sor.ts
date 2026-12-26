import type { RulePackage, ValueSource } from "@compdesk/rules";

// The IJF rule package (S1.2). Every value was compared with the text of the IJF Sport and
// Organisation Rules, version 14 August 2026, Appendix D (IJF Refereeing Rules); see
// docs/research/s1.2-ijf-package.md. Pages are the printed page numbers of that PDF.
//
// Immutable once published: any change is a new version. After a change, bump the version; the
// package test then fails and prints the new checksum to paste below.

const SOR = (article: string, page: number, note?: string): ValueSource => ({
  document: "IJF Sport and Organisation Rules (SOR), Appendix D: IJF Refereeing Rules",
  version: "14 August 2026",
  article,
  page,
  status: "verified",
  ...(note ? { note } : {}),
});

export const IJF_SOR: RulePackage = {
  id: "ijf-sor",
  version: "1.0.0",
  sport: "judo",
  title: "IJF Sport and Organisation Rules, 14 August 2026",
  extends: null,
  values: {
    scores: { yuko: true, wazaAriForIppon: 2 },
    matchSeconds: 240,
    ipponStopsClock: true,
    osaekomi: { yukoSeconds: 5, wazaAriSeconds: 10, ipponSeconds: 20 },
    shido: { hansokuMakeAt: 3, decidesAtFullTime: false, decidesInGoldenScore: false },
    fullTimeTie: "golden-score",
    goldenScore: { limitSeconds: null, osaekomiEndsAtFirstThreshold: true, afterLimit: null },
    medical: { treatmentsAllowed: 2, timerSeconds: null },
    restrictedTechniques: [],
    fusenCountdownSeconds: 30,
  },
  sources: {
    "scores.yuko": SOR(
      "15",
      168,
      "Yuko is a score; yuko are counted but never add up to waza-ari (p. 169).",
    ),
    "scores.wazaAriForIppon": SOR("16", 172, "A second waza-ari is waza-ari-awasete-ippon."),
    matchSeconds: SOR("6.1", 152, "4 minutes real contest time for seniors, juniors and cadets."),
    ipponStopsClock: SOR(
      "13.2",
      163,
      "Sore-made when one athlete scores ippon or waza-ari-awasete-ippon.",
    ),
    "osaekomi.yukoSeconds": SOR("7", 152, "Yuko: 5 seconds or more but less than 10."),
    "osaekomi.wazaAriSeconds": SOR("7", 152, "Waza-ari: 10 seconds or more but less than 20."),
    "osaekomi.ipponSeconds": SOR("7", 152, "Ippon: 20 seconds."),
    "shido.hansokuMakeAt": SOR("18", 175, "Two shido can be given; the third is hansoku-make."),
    "shido.decidesAtFullTime": SOR(
      "13.3 b",
      164,
      "Equal technical scores go to golden score regardless of the number of shido (also Art. 18, p. 175).",
    ),
    "shido.decidesInGoldenScore": SOR(
      "13.4",
      164,
      "Golden score is won by a technical score, hansoku-make or kiken-gachi; shido alone does not decide.",
    ),
    fullTimeTie: SOR("13.3 b", 164),
    "goldenScore.limitSeconds": SOR("13.4", 164, "There is no time limit for golden score."),
    "goldenScore.osaekomiEndsAtFirstThreshold": SOR(
      "13.4 d",
      164,
      "An osaekomi started in golden score gives yuko after 5 seconds and the contest ends.",
    ),
    "goldenScore.afterLimit": SOR("13.4", 164, "No limit, so nothing follows a limit."),
    "medical.treatmentsAllowed": SOR(
      "20.3.1",
      198,
      "Treatment for bleeding on two occasions only; a third gives kiken-gachi unless the IJF Ad Hoc Commission allows an exception.",
    ),
    "medical.timerSeconds": SOR(
      "20.2",
      197,
      "No fixed time is stated; the doctor examines the athlete in the shortest time possible.",
    ),
    restrictedTechniques: SOR(
      "9.7",
      155,
      "No technique group is restricted for seniors. The single techniques not allowed in IJF events are penalties the referee gives (Art. 18).",
    ),
    fusenCountdownSeconds: SOR("19.1", 195, "Fusen-gachi under the 30-second rule."),
  },
  checksum: "3bd10b11dc8dde87b517d7edad5806d75fe7bffdb035a2b57cf6948994c3b349",
};

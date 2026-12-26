import type { ValueSource } from "@compdesk/rules";

// Age classes and weight classes (S2.5), as data with their sources. Open (ADR-0009 amendment):
// an open weigh-in or registration app needs the limits. Placing athletes in classes, merging
// and splitting is the closed competition core. Each value was compared with the original PDF;
// pages are PDF pages. See docs/research/s2.5-categories.md.
//
// Immutable once published: any change is a new version of the table.

export type Sex = "F" | "M";

/** A weight class as written in the rules: "-40" (up to and including 40 kg) or "+48" (over 48 kg). */
export type WeightLimit = `-${number}` | `+${number}`;

export interface AgeClass {
  /** Stable id within the table, e.g. "U13". */
  readonly id: string;
  /** Ages in the competition year (calendar year minus birth year), inclusive. */
  readonly minAge: number;
  readonly maxAge: number | null;
  /** Fixed weight classes per sex; null where the rules require floating groups. */
  readonly weights: Readonly<Record<Sex, readonly WeightLimit[]>> | null;
  /** Whether the rules allow floating groups instead of fixed classes. */
  readonly floatingAllowed: boolean;
  /** Boys and girls compete together (U9, TB 17.1). */
  readonly mixedSex?: boolean;
  /** The match rule package the class uses ("id@version"). */
  readonly rules: string;
  /**
   * Regular contest time in seconds, for the schedule's estimate and the rest time (TB 17.4:
   * rest is one contest time, two at A-competitions). Kept here because the rule packages cover
   * only some classes so far.
   */
  readonly matchSeconds: number;
  readonly matchSource: ValueSource;
  readonly source: ValueSource;
  /**
   * TB 1.6: the older classes an athlete of this age class may compete in, and when no
   * dispensation is needed ("last-year": only in the last year of the class; "always": all).
   * Anything else needs a dispensation the competition leader checks. Added in version 1.1.0.
   */
  readonly up?: readonly AgeClassUp[];
}

export interface AgeClassUp {
  readonly to: string;
  readonly free: "last-year" | "always";
  readonly source: ValueSource;
}

export interface CategoryTable {
  readonly id: string;
  readonly version: string;
  readonly title: string;
  readonly ageClasses: readonly AgeClass[];
}

const TB = (article: string, page: number, note?: string): ValueSource => ({
  document: "Svenska Judoförbundet, Tävlingsbestämmelser (TB) för Shiai",
  version: "2026:1.1 (valid from 2026-03-20)",
  article,
  page,
  status: "verified",
  ...(note === undefined ? {} : { note }),
});

const SOR = (article: string, page: number, note?: string): ValueSource => ({
  document: "IJF Sport and Organisation Rules (SOR)",
  version: "14 August 2026",
  article,
  page,
  status: "verified",
  ...(note === undefined ? {} : { note }),
});

const SENIOR_M: readonly WeightLimit[] = ["-60", "-66", "-73", "-81", "-90", "-100", "+100"];
const SENIOR_F: readonly WeightLimit[] = ["-48", "-52", "-57", "-63", "-70", "-78", "+78"];
const IJF = "ijf-sor@1.0.0";

/**
 * Swedish federation rules: age classes TB 17.1 (p. 28), weight classes TB 17.3 (p. 29). Where
 * ranges overlap (U18, U21, seniors), an athlete is placed in the youngest class the event uses.
 */
export const SE_TB_2026: CategoryTable = {
  id: "se-tb-2026",
  version: "1.1.0",
  title: "Svenska Judoförbundet, TB 2026:1.1",
  ageClasses: [
    {
      id: "U9",
      minAge: 6,
      maxAge: 8,
      weights: null,
      floatingAllowed: true,
      up: [{ to: "U11", free: "last-year", source: TB("1.6", 6) }],
      mixedSex: true,
      rules: IJF,
      matchSeconds: 120,
      matchSource: TB("17.4", 30, "Boys and girls U9: 2 minutes, then golden score."),
      source: TB(
        "17.1, 17.3",
        29,
        "Boys and girls together; floating groups of 3, 4 or 5, or 6 as a double pool.",
      ),
    },
    {
      id: "U11",
      minAge: 9,
      maxAge: 10,
      weights: null,
      floatingAllowed: true,
      up: [{ to: "U13", free: "last-year", source: TB("1.6", 6) }],
      rules: IJF,
      matchSeconds: 120,
      matchSource: TB("17.4", 30, "Boys and girls U11: 2 minutes, then golden score."),
      source: TB("17.1, 17.3", 29, "Floating groups of 3, 4 or 5, or 6 as a double pool."),
    },
    {
      id: "U13",
      minAge: 11,
      maxAge: 12,
      weights: {
        F: ["-28", "-32", "-36", "-40", "-44", "-48", "+48"],
        M: ["-27", "-30", "-34", "-38", "-42", "-46", "-50", "-55", "+55"],
      },
      floatingAllowed: true,
      up: [{ to: "U15", free: "last-year", source: TB("1.6", 6) }],
      rules: "se-tb-u13@1.0.0",
      matchSeconds: 180,
      matchSource: TB("17.4", 30, "Boys and girls U13: 3 minutes plus golden score."),
      source: TB(
        "17.1, 17.3",
        29,
        'The PDF prints the boys\' list as "-50 -55" without a comma; read as -50, -55.',
      ),
    },
    {
      id: "U15",
      minAge: 13,
      maxAge: 14,
      weights: {
        F: ["-32", "-36", "-40", "-44", "-48", "-52", "-57", "-63", "+63"],
        M: ["-34", "-38", "-42", "-46", "-50", "-55", "-60", "-66", "-73", "+73"],
      },
      floatingAllowed: true,
      up: [{ to: "U18", free: "last-year", source: TB("1.6", 6) }],
      rules: IJF,
      matchSeconds: 180,
      matchSource: TB("17.4", 30, "Boys and girls U15: 3 minutes plus golden score."),
      source: TB(
        "17.1, 17.3",
        29,
        "Match time 3 minutes (TB 17.4) is not yet a rule package; IJF is used.",
      ),
    },
    {
      id: "U18",
      minAge: 15,
      maxAge: 17,
      weights: {
        F: ["-40", "-44", "-48", "-52", "-57", "-63", "-70", "+70"],
        M: ["-46", "-50", "-55", "-60", "-66", "-73", "-81", "-90", "+90"],
      },
      floatingAllowed: false,
      up: [
        { to: "U21", free: "always", source: TB("1.6", 6) },
        { to: "Senior", free: "always", source: TB("1.6", 6) },
      ],
      rules: IJF,
      matchSeconds: 240,
      matchSource: TB("17.4", 30, "Boys and girls U18: 4 minutes plus golden score."),
      source: TB("17.1, 17.3", 29),
    },
    {
      id: "U21",
      minAge: 17,
      maxAge: 20,
      weights: {
        F: ["-44", "-48", "-52", "-57", "-63", "-70", "-78", "+78"],
        M: ["-55", "-60", "-66", "-73", "-81", "-90", "-100", "+100"],
      },
      floatingAllowed: false,
      rules: IJF,
      matchSeconds: 240,
      matchSource: TB("17.4", 30, "Men and women U21: 4 minutes plus golden score."),
      source: TB(
        "17.1, 17.3",
        29,
        "At the U21 Swedish championships the lower age is 15 (TB 17.1); not handled here.",
      ),
    },
    {
      id: "Senior",
      minAge: 17,
      maxAge: null,
      weights: { F: SENIOR_F, M: SENIOR_M },
      floatingAllowed: false,
      rules: IJF,
      matchSeconds: 240,
      matchSource: TB("17.4", 30, "Men and women: 4 minutes plus golden score."),
      source: TB("17.1, 17.3", 29),
    },
    {
      id: "Veteran",
      minAge: 30,
      maxAge: null,
      weights: { F: SENIOR_F, M: SENIOR_M },
      floatingAllowed: false,
      rules: IJF,
      matchSeconds: 180,
      matchSource: TB(
        "17.4",
        30,
        "Veterans: 3 minutes; veterans 60+ 2.5 minutes plus 1 minute golden score (not split out yet).",
      ),
      source: TB(
        "17.1, 17.2, 17.3",
        29,
        "Age categories (F12/M12, F34/M34, F56/M56) and grade classes A/B are not yet split out.",
      ),
    },
  ],
};

/** IJF: age groups SOR 2.3 (p. 35), weight categories SOR 2.2.1 (p. 33); juniors use the senior categories. */
export const IJF_SOR_2026: CategoryTable = {
  id: "ijf-sor-2026",
  version: "1.0.0",
  title: "IJF SOR, 14 August 2026",
  ageClasses: [
    {
      id: "Cadet",
      minAge: 15,
      maxAge: 17,
      weights: {
        F: ["-40", "-44", "-48", "-52", "-57", "-63", "-70", "+70"],
        M: ["-50", "-55", "-60", "-66", "-73", "-81", "-90", "+90"],
      },
      floatingAllowed: false,
      rules: IJF,
      matchSeconds: 240,
      matchSource: SOR("6.1", 152, "4 minutes real contest time for seniors, juniors and cadets."),
      source: SOR("2.2.1, 2.3", 33),
    },
    {
      id: "Junior",
      minAge: 15,
      maxAge: 20,
      weights: { F: SENIOR_F, M: SENIOR_M },
      floatingAllowed: false,
      rules: IJF,
      matchSeconds: 240,
      matchSource: SOR("6.1", 152, "4 minutes real contest time for seniors, juniors and cadets."),
      source: SOR("2.2.1, 2.3", 33),
    },
    {
      id: "Senior",
      minAge: 15,
      maxAge: null,
      weights: { F: SENIOR_F, M: SENIOR_M },
      floatingAllowed: false,
      rules: IJF,
      matchSeconds: 240,
      matchSource: SOR("6.1", 152, "4 minutes real contest time for seniors, juniors and cadets."),
      source: SOR("2.2.1, 2.3", 33, "Only a lower age limit of 15."),
    },
  ],
};

export const CATEGORY_TABLES: readonly CategoryTable[] = [SE_TB_2026, IJF_SOR_2026];

export function lookupCategoryTable(id: string): CategoryTable | undefined {
  return CATEGORY_TABLES.find((t) => t.id === id);
}

/** The number in a weight limit: "-40" → 40, "+48" → 48. */
export function limitKg(limit: WeightLimit): number {
  return Number(limit.slice(1));
}

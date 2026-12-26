import { err, ok, type Result } from "@compdesk/kernel";
import type { PackageLookup } from "@compdesk/rules";
import {
  checkMatPackage,
  MAT_PACKAGE_FORMAT,
  type Destination,
  type MatMatch,
  type MatPackage,
  type Start,
} from "./format.js";

// Phase 1 has no competition core, so a mat's queue is typed in or read from a CSV file (S1.12).
// One row per match, in queue order. Commas or semicolons (as spreadsheet programs in many countries
// save CSV) are both accepted; the header row decides.
//
//   match;category;rules;white;white_club;blue;blue_club;winner_to;loser_to
//   1;U13 boys -38;se-tb-u13@1.0.0;Anna Berg;Club A;Cleo Dahl;Club B;3/white;
//   3;U13 boys -38;se-tb-u13@1.0.0;;;;;;
//
// Optional columns (S1.6): `white_country` and `blue_country` (ISO 3166-1 alpha-2, such as SE, for
// the flag) and `round` (shown on screens, such as "Semi-final").
//
// An empty athlete is filled through the map (`winner_to` / `loser_to` give "match number/side");
// BYE means nobody comes.

export const CSV_COLUMNS = [
  "match",
  "category",
  "rules",
  "white",
  "white_club",
  "blue",
  "blue_club",
  "winner_to",
  "loser_to",
] as const;

/** Columns a file may leave out. */
export const CSV_OPTIONAL_COLUMNS = ["white_country", "blue_country", "round"] as const;

export type CsvError = { line: number; code: string; detail?: string };

/** Splits CSV text into rows of fields; handles quoted fields with the separator or quotes inside. */
export function parseCsv(text: string, separator: "," | ";"): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === separator) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Builds a mat package from CSV text. Errors name the line (1 is the header). */
export function matPackageFromCsv(
  text: string,
  options: { matName: string; version: number; lookupRules: PackageLookup },
): Result<MatPackage, CsvError[]> {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const separator = firstLine.includes(";") ? ";" : ",";
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ""), separator);
  const names = (header ?? []).map((h) => h.trim().toLowerCase());
  const missing = CSV_COLUMNS.filter((c) => !names.includes(c));
  if (missing.length > 0)
    return err([{ line: 1, code: "missing-columns", detail: missing.join(", ") }]);

  const errors: CsvError[] = [];
  const categories = new Map<string, MatPackage["categories"][number]>();
  const athletes = new Map<string, MatPackage["athletes"][number]>();
  const parsed: {
    line: number;
    number: number;
    category: string;
    round: string;
    white: Start;
    blue: Start;
    winner: string;
    loser: string;
  }[] = [];

  rows.forEach((cells, i) => {
    const line = i + 2;
    const get = (
      col: (typeof CSV_COLUMNS)[number] | (typeof CSV_OPTIONAL_COLUMNS)[number],
    ): string => {
      const at = names.indexOf(col);
      return at < 0 ? "" : (cells[at] ?? "").trim();
    };
    const number = Number(get("match"));
    if (!Number.isInteger(number) || number < 1) {
      errors.push({ line, code: "bad-match-number", detail: get("match") });
      return;
    }
    const categoryName = get("category");
    const categoryId = slug(categoryName);
    if (!categoryId) {
      errors.push({ line, code: "missing-category" });
      return;
    }
    if (!categories.has(categoryId)) {
      const [id, version] = get("rules").split("@");
      const pkg = id && version ? options.lookupRules(id, version) : undefined;
      if (!pkg) {
        errors.push({ line, code: "unknown-rules", detail: get("rules") });
        return;
      }
      categories.set(categoryId, {
        id: categoryId,
        name: categoryName,
        rules: { id: pkg.id, version: pkg.version, checksum: pkg.checksum },
      });
    }
    const start = (name: string, club: string, countryCell: string): Start => {
      if (name === "") return null;
      if (name.toUpperCase() === "BYE") return { bye: true };
      const id = slug(`${name} ${club}`);
      const country = countryCell.toUpperCase();
      const known = athletes.get(id);
      if (!known) {
        athletes.set(id, {
          id,
          name,
          ...(club ? { club } : {}),
          ...(country ? { country } : {}),
        });
      } else if (country && known.country === undefined) {
        athletes.set(id, { ...known, country });
      } else if (country && known.country !== country) {
        errors.push({
          line,
          code: "country-differs",
          detail: `${name}: ${known.country} / ${country}`,
        });
      }
      return { athlete: id };
    };
    parsed.push({
      line,
      number,
      category: categoryId,
      round: get("round"),
      white: start(get("white"), get("white_club"), get("white_country")),
      blue: start(get("blue"), get("blue_club"), get("blue_country")),
      winner: get("winner_to"),
      loser: get("loser_to"),
    });
  });

  const numbers = new Set(parsed.map((p) => p.number));
  const destination = (value: string, line: number, column: string): Destination | undefined => {
    if (value === "") return undefined;
    const found = /^(\d+)\s*\/\s*(white|blue)$/i.exec(value);
    const target = found ? Number(found[1]) : Number.NaN;
    if (!found || !numbers.has(target)) {
      errors.push({ line, code: "bad-destination", detail: `${column}: ${value}` });
      return undefined;
    }
    return { match: String(target), side: (found[2] ?? "").toLowerCase() as Destination["side"] };
  };

  const matches: MatMatch[] = parsed.map((p) => {
    const winner = destination(p.winner, p.line, "winner_to");
    const loser = destination(p.loser, p.line, "loser_to");
    return {
      id: String(p.number),
      number: p.number,
      category: p.category,
      ...(p.round ? { round: p.round } : {}),
      white: p.white,
      blue: p.blue,
      next: { ...(winner ? { winner } : {}), ...(loser ? { loser } : {}) },
    };
  });
  if (errors.length > 0) return err(errors);

  const pkg: MatPackage = {
    format: MAT_PACKAGE_FORMAT,
    version: options.version,
    mat: { name: options.matName },
    categories: [...categories.values()],
    athletes: [...athletes.values()],
    matches,
  };
  const checked = checkMatPackage(pkg);
  return checked.ok
    ? ok(pkg)
    : err(checked.error.map((e) => ({ line: 0, code: e.code, detail: e.detail })));
}

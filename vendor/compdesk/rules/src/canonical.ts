/** A JSON value as rule data may hold it. */
export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/**
 * Canonical JSON: object keys sorted, no whitespace, integers only as numbers. The same data always
 * gives the same text, so the checksum does not depend on key order.
 */
export function canonicalJson(value: JsonValue): string {
  if (value === null || typeof value === "boolean" || typeof value === "string")
    return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError("Rule data cannot hold NaN or Infinity");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  // A key holding undefined (an optional field left out) is treated as absent, as JSON.stringify does.
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k] as JsonValue)}`).join(",")}}`;
}

export const isPlainObject = (v: unknown): v is { [key: string]: JsonValue } =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Every leaf of a value as a dot path. Arrays are leaves: a package sets a whole list, never part of
 * one. An empty object is not a leaf and has no paths.
 */
export function leafPaths(value: JsonValue, prefix = ""): string[] {
  if (!isPlainObject(value)) return prefix === "" ? [] : [prefix];
  return Object.keys(value)
    .sort()
    .flatMap((k) => leafPaths(value[k] as JsonValue, prefix === "" ? k : `${prefix}.${k}`));
}

/** The value at a dot path, or undefined. */
export function getPath(value: JsonValue, path: string): JsonValue | undefined {
  let current: JsonValue | undefined = value;
  for (const key of path.split(".")) {
    if (!isPlainObject(current)) return undefined;
    current = current[key];
  }
  return current;
}

/** Deep merge for inheritance: objects merge key by key; anything else in `child` replaces the parent. */
export function mergeValues(parent: JsonValue, child: JsonValue): JsonValue {
  if (!isPlainObject(parent) || !isPlainObject(child)) return child;
  const out: { [key: string]: JsonValue } = { ...parent };
  for (const [k, v] of Object.entries(child))
    out[k] = k in parent ? mergeValues(parent[k] as JsonValue, v) : v;
  return out;
}

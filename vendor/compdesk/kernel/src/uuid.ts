// Ids are UUIDv7 (docs/architecture.md): time-ordered, safe to create offline on any device.
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** True if the string is a lower-case UUIDv7. */
export function isUuidV7(value: string): boolean {
  return UUID_V7.test(value);
}

/** Creation time (Unix milliseconds) encoded in the first 48 bits of a UUIDv7. */
export function uuidV7Timestamp(value: string): number | undefined {
  if (!isUuidV7(value)) return undefined;
  return Number.parseInt(value.slice(0, 8) + value.slice(9, 13), 16);
}

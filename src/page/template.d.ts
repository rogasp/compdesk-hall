// SPDX-License-Identifier: GPL-3.0-or-later
export type Template = { format: string; name: string; palette: Record<string, string>; scenes: Record<string, Record<string, unknown>[]>; sponsors: string[]; images: Record<string, string> };
export const FORMAT: string;
export const MAX_BYTES: number;
export const WIDTH: number;
export const HEIGHT: number;
export const SCENES: string[];
export const PALETTE: string[];
export const TYPES: string[];
export const FONTS: Record<string, number[]>;
export class Wrong extends Error {
  constructor(code: string, place?: string);
  code: string;
  place: string;
}
export function clean(x: unknown): Template;

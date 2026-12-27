// SPDX-License-Identifier: GPL-3.0-or-later
import type { Template } from "./template.js";
export const BUILT_IN: string[];
export function builtIn(id: string, n?: (key: string) => string): Template;

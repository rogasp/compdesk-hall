// SPDX-License-Identifier: GPL-3.0-or-later
/** Lets Node run the vendored CompDesk packages from source. Loaded with `node --import`. */
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    const open = /^@compdesk\/([a-z-]+)$/.exec(specifier);
    if (open !== null)
      return next(new URL(`../vendor/compdesk/${open[1]}/src/index.ts`, import.meta.url).href, context);
    if (specifier.startsWith(".") && specifier.endsWith(".js") && context.parentURL?.includes("/vendor/compdesk/"))
      return next(`${specifier.slice(0, -3)}.ts`, context);
    return next(specifier, context);
  },
});

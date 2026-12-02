/**
 * Hermod canvas host half.
 *
 * The browser UI lives in `./client`; this Node face only carries the plugin
 * identity so the DSH Loader can mount the package. Canvas data access will be
 * wired to Heimdall's host service in a later milestone.
 */

import type { Context } from '@deepseek-ai/cordis'

export const name = 'hermod-canvas'

export function apply(_ctx: Context): void {
  // No host-side registration yet: the canvas is a pure client panel until the
  // Heimdall canvas service is exposed.
}

/**
 * Whether the dev tools are in: the `window.__tc3d` test hook and what it drives and reads. True on a development
 * server and in a build made with `TC3D_DEV_TOOLS=1` (vite.config.ts); a release drops the code behind it.
 */
export const HAS_DEV_TOOLS: boolean = import.meta.env.DEV || __DEV_TOOLS__

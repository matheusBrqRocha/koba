import { resolve } from 'node:path';

/**
 * Resolves the sibling tangerina-web-core checkout. Honors DS_ROOT for portability
 * across machines; falls back to the documented sibling-repo convention.
 */
export const resolveDsRoot = (kobaRoot) =>
  process.env.DS_ROOT ? resolve(process.env.DS_ROOT) : resolve(kobaRoot, '../tangerina-web-core');

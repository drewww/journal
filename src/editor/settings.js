// Behavior conventions under evaluation (prototype.md §5). The debug panel
// flips these live; tree ops read them via ctx.options.

import { DEFAULT_OPTIONS } from './tree.js';

export const settings = { ...DEFAULT_OPTIONS };

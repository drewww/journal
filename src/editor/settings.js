// Behavior conventions, settled after M0: Enter at the end of a parent makes a
// first child; Shift-Tab makes following siblings children of the outdented
// bullet. tree.js still accepts other options (and tests them), but the app
// uses these defaults.

import { DEFAULT_OPTIONS } from './tree.js';

export const settings = Object.freeze({ ...DEFAULT_OPTIONS });

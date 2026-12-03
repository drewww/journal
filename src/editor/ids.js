// Id + clock helpers, swappable in tests.

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let s = 'n_';
  for (const b of bytes) s += ALPHABET[b % 36];
  return s;
}

export const nowISO = () => new Date().toISOString();

/** The default context passed to tree ops. Tests build their own. */
export const liveCtx = (options) => ({ newId: randomId, now: nowISO, options });

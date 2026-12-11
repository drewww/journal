// Id + clock helpers, swappable in tests.

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** A random id: `prefix` + 10 of [0-9a-z]. Bullets are 'n_…', people 'p_…'. */
export function randomId(prefix = 'n_') {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let s = prefix;
  for (const b of bytes) s += ALPHABET[b % 36];
  return s;
}

export const nowISO = () => new Date().toISOString();

/** The default context passed to tree ops. Tests build their own. */
export const liveCtx = () => ({ newId: randomId, now: nowISO });

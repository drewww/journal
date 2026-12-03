// Password hashing shared by the set-password script and the tests.
// Format: pbkdf2-sha256$<iterations>$<salt base64>$<hash base64>
// 100,000 iterations is the maximum Cloudflare Workers' PBKDF2 allows.

export const ITERATIONS = 100_000;

const b64 = (bytes) => Buffer.from(bytes).toString('base64');

export async function hashPassword(password, iterations = ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return `pbkdf2-sha256$${iterations}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

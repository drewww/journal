// GET /api/whoami → { email, iat, exp } from the Cloudflare Access JWT.
//
// Access adds a signed JWT to every request it lets through. The spike only
// reads its payload (to see when the session was issued); Access itself is
// doing the enforcement. The real app (M3) should verify the signature too.

export async function onRequestGet({ request }) {
  const jwt = request.headers.get('cf-access-jwt-assertion');
  if (!jwt) return Response.json({ email: null, note: 'no Access JWT (local dev, or Access not configured)' });
  const payload = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  return Response.json({ email: payload.email, iat: payload.iat, exp: payload.exp });
}

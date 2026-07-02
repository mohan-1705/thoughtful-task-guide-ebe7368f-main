// Server-only: verify Firebase ID tokens via Google's public JWKS.
import { jwtVerify, createRemoteJWKSet } from "jose";

const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

export async function verifyFirebaseToken(token: string): Promise<{ uid: string; email?: string }> {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("Missing FIREBASE_PROJECT_ID");
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  if (!payload.sub) throw new Error("Invalid token: no sub");
  return { uid: payload.sub as string, email: payload.email as string | undefined };
}

export async function requireAuth(request: Request): Promise<{ uid: string; email?: string }> {
  const header = request.headers.get("authorization") || request.headers.get("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new Response("Unauthorized", { status: 401 });
  try {
    return await verifyFirebaseToken(token);
  } catch (e) {
    throw new Response("Unauthorized: " + (e instanceof Error ? e.message : "invalid"), { status: 401 });
  }
}

import { NextResponse } from "next/server";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";

const AUTH_TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET ?? "change-this-secret";
const TOKEN_LIFETIME_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type TokenPayload = { userId: string; email: string; exp: number };

function toBase64Url(value: string) {
  return Buffer.from(value)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function fromBase64Url(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string) {
  const [salt, derived] = storedHash.split("$");
  if (!salt || !derived) return false;
  const computed = scryptSync(password, salt, 64);
  return timingSafeEqual(computed, Buffer.from(derived, "hex"));
}

export function signToken(payload: Record<string, string | number>) {
  const header = toBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = toBase64Url(
    JSON.stringify({ ...payload, exp: Date.now() + TOKEN_LIFETIME_SECONDS * 1000 })
  );
  const signature = createHmac("sha256", AUTH_TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${header}.${body}.${signature}`;
}

export async function verifyToken(token: string): Promise<TokenPayload | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = createHmac("sha256", AUTH_TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return null;
  }

  try {
    const payload = JSON.parse(fromBase64Url(body));
    if (typeof payload?.exp !== "number" || Date.now() > payload.exp) {
      return null;
    }
    return payload as TokenPayload;
  } catch {
    return null;
  }
}

export async function parseAuthToken(request: Request): Promise<TokenPayload | null> {
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return null;
  return verifyToken(header.replace(/^Bearer\s+/, ""));
}

export async function requireAuth(request: Request): Promise<TokenPayload | NextResponse> {
  const tokenPayload = await parseAuthToken(request);
  if (!tokenPayload) {
    return NextResponse.json(
      { success: false, message: "Authentication required." },
      { status: 401 }
    );
  }
  return tokenPayload;
}

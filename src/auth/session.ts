export const SESSION_COOKIE = "__Host-wf_session";
export const STATE_COOKIE = "__Host-wf_oauth_state";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;
export const STATE_TTL_SECONDS = 60 * 10;

const COOKIE_ATTR = "HttpOnly; Secure; SameSite=Lax; Path=/";

export function serializeCookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; ${COOKIE_ATTR}; Max-Age=${maxAge}`;
}

export function clearCookie(name: string): string {
  return `${name}=; ${COOKIE_ATTR}; Max-Age=0`;
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq) === name) return trimmed.slice(eq + 1);
  }
  return null;
}

export function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64urlEncode(bytes);
}

export function safeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

export interface StateEnvelope {
  state: string;
  exp: number;
  returnTo: string;
}

export async function sealState(secret: string, envelope: StateEnvelope): Promise<string> {
  const payload = base64urlEncode(new TextEncoder().encode(JSON.stringify(envelope)));
  const sig = await hmac(secret, payload);
  return `${payload}.${sig}`;
}

export async function openState(secret: string, token: string, nowSeconds: number): Promise<StateEnvelope | null> {
  const parsed = await openPayload(secret, token);
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.state !== "string" || typeof record.exp !== "number" || typeof record.returnTo !== "string") return null;
  if (record.exp < nowSeconds) return null;
  return { state: record.state, exp: record.exp, returnTo: sanitizeReturnPath(record.returnTo) };
}

export async function signSession(secret: string, discordId: string, nowSeconds: number, ttl = SESSION_TTL_SECONDS): Promise<string> {
  const payload = base64urlEncode(new TextEncoder().encode(JSON.stringify({ sub: discordId, exp: nowSeconds + ttl })));
  const sig = await hmac(secret, payload);
  return `${payload}.${sig}`;
}

export async function readSession(secret: string, token: string, nowSeconds: number): Promise<string | null> {
  const parsed = await openPayload(secret, token);
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.sub !== "string" || !record.sub) return null;
  if (typeof record.exp !== "number" || record.exp < nowSeconds) return null;
  return record.sub;
}

export function sanitizeReturnPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("\n") || value.includes("\r")) return "/";
  if (!/^\/[A-Za-z0-9._~/-]*(\?[A-Za-z0-9._~%=&-]*)?$/.test(value)) return "/";
  return value;
}

async function openPayload(secret: string, token: string): Promise<unknown> {
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return null;
  const expected = await hmac(secret, payload);
  if (!safeEqual(expected, sig)) return null;
  try {
    return JSON.parse(new TextDecoder().decode(base64urlDecode(payload)));
  } catch {
    return null;
  }
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return base64urlEncode(new Uint8Array(signature));
}

function base64urlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] ?? 0);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64urlDecode(value: string): Uint8Array {
  const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - (value.length % 4));
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/") + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

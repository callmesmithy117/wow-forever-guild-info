"use strict";

export function jsonResponse(status, body, headers = {}) {
  const text = body == null ? "" : JSON.stringify(body);
  const headerMap = new Map(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headerMap.get(String(name).toLowerCase()) ?? null },
    text: async () => text,
  };
}

export function scriptedFetch(handler) {
  const calls = [];
  return {
    calls,
    fetch: async (url, options = {}) => {
      const call = {
        url: String(url),
        method: options.method || "GET",
        options,
      };
      calls.push(call);
      return handler(call, calls);
    },
  };
}

export const TOKEN = {
  access_token: "test-token-value",
  token_type: "bearer",
  expires_in: 120,
};

export function tokenResponse() {
  return jsonResponse(200, TOKEN);
}

export function isTokenCall(call) {
  return call.method === "POST" && call.url.startsWith("https://oauth.battle.net/token");
}

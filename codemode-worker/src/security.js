const encoder = new TextEncoder();

/** Constant-time comparison of hashes; fail closed for missing tokens. */
export async function verifyBearer(request, expectedToken) {
  if (typeof expectedToken !== "string" || expectedToken.length < 32) return false;
  const header = request.headers.get("Authorization") || "";
  if (!header.startsWith("Bearer ")) return false;
  const supplied = header.slice(7);
  if (!supplied || supplied.length > 4096) return false;
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
    crypto.subtle.digest("SHA-256", encoder.encode(expectedToken)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export function verifyUpstreamConfig(env) {
  if (!env.PYTHON_MCP_URL || !env.PYTHON_MCP_TOKEN || env.PYTHON_MCP_TOKEN.length < 32) {
    throw new Error("PYTHON_MCP_URL / PYTHON_MCP_TOKEN are not configured");
  }
  const url = new URL(env.PYTHON_MCP_URL);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/mcp") {
    throw new Error("PYTHON_MCP_URL must be an HTTPS origin with /mcp path and no credentials/query");
  }
  return url;
}

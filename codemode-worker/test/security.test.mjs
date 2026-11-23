import test from "node:test";
import assert from "node:assert/strict";
import { verifyBearer, verifyUpstreamConfig } from "../src/security.js";
const token = "a".repeat(64);

test("correct caller bearer token is accepted", async () => {
  assert.equal(await verifyBearer(new Request("https://test/mcp", { headers: { Authorization: `Bearer ${token}` } }), token), true);
});
test("missing, short, or wrong caller bearer is refused", async () => {
  assert.equal(await verifyBearer(new Request("https://test/mcp"), token), false);
  assert.equal(await verifyBearer(new Request("https://test/mcp", { headers: { Authorization: "Bearer invalid" } }), token), false);
  assert.equal(await verifyBearer(new Request("https://test/mcp", { headers: { Authorization: `Bearer ${token}` } }), "short"), false);
});
test("upstream must be HTTPS with fixed /mcp path", () => {
  assert.equal(verifyUpstreamConfig({ PYTHON_MCP_URL: "https://mcp.example.com/mcp", PYTHON_MCP_TOKEN: token }).pathname, "/mcp");
  for (const bad of ["http://mcp.example.com/mcp", "https://mcp.example.com/other", "https://a:b@mcp.example.com/mcp", "https://mcp.example.com/mcp?key=secret"]) {
    assert.throws(() => verifyUpstreamConfig({ PYTHON_MCP_URL: bad, PYTHON_MCP_TOKEN: token }));
  }
});

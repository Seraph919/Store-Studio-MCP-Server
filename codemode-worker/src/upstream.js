import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { verifyUpstreamConfig } from "./security.js";

/**
 * The Cloudflare Worker acts as an MCP client to the unchanged Python tool server.
 * Secrets stay on this host side and are never exposed to the code sandbox.
 */
export async function callPythonTool(env, name, args) {
  const url = verifyUpstreamConfig(env);
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: `Bearer ${env.PYTHON_MCP_TOKEN}` } },
  });
  const client = new Client({ name: "ecommerce-codemode-bridge", version: "1.0.0" });
  try {
    await client.connect(transport);
    return await client.callTool({ name, arguments: args });
  } catch (error) {
    // Do not include auth headers, request bodies, or customer data in errors/logs.
    console.error("Python MCP forwarding failed", { tool: name });
    throw new Error("Python MCP tool unavailable. Check the protected upstream connection.");
  } finally {
    await client.close();
  }
}

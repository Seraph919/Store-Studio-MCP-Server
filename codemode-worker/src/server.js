import { DynamicWorkerExecutor } from "@cloudflare/codemode";
import { codeMcpServer } from "@cloudflare/codemode/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createLegacyMcpHandler } from "agents/mcp";
import { z } from "zod";
import { TOOL_DEFINITIONS } from "./definitions.js";
import { verifyBearer, verifyUpstreamConfig } from "./security.js";
import { callPythonTool } from "./upstream.js";

function inputSchema(parameters) {
  const shape = {};
  for (const [name, spec] of Object.entries(parameters)) {
    let value;
    switch (spec.type) {
      case "integer": value = z.number().int(); break;
      case "string": value = z.string(); break;
      case "boolean": value = z.boolean(); break;
      default: throw new Error(`Unknown parameter type for ${name}`);
    }
    if (spec.min !== undefined) value = value.min(spec.min);
    if (spec.max !== undefined) value = value.max(spec.max);
    if (Object.hasOwn(spec, "default")) value = value.default(spec.default);
    shape[name] = value;
  }
  return shape;
}

export function createPassthroughServer(env, forward = callPythonTool) {
  const upstream = new McpServer({ name: "ecommerce-python-tools", version: "1.0.0" });
  for (const [name, spec] of Object.entries(TOOL_DEFINITIONS)) {
    upstream.registerTool(name, { description: spec.description, inputSchema: inputSchema(spec.args) },
      async (args) => forward(env, name, args));
  }
  return upstream;
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path === "/health" && request.method === "GET") {
      return new Response("ok", { headers: { "Content-Type": "text/plain" } });
    }
    if (path !== "/mcp") return new Response("Not Found", { status: 404 });
    if (!(await verifyBearer(request, env.CODEMODE_CLIENT_TOKEN))) {
      return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
    }
    try {
      verifyUpstreamConfig(env);
      if (!env.LOADER) throw new Error("Missing LOADER binding");
      const upstream = createPassthroughServer(env);
      const server = await codeMcpServer({
        server: upstream,
        executor: new DynamicWorkerExecutor({ loader: env.LOADER }),
        description: `Execute read-only seller operations with JavaScript. Each codemode method calls the authenticated Python MCP server. Never reveal unnecessary customer information; get_order_details is private. Sales totals are not necessarily paid revenue and no currency is guaranteed.\n\n{{types}}\n\n{{example}}`,
      });
      return await createLegacyMcpHandler(server, { route: "/mcp" })(request, env, ctx);
    } catch (error) {
      console.error("Code Mode request failed", error instanceof Error ? error.name : "UnknownError");
      return new Response("MCP service unavailable", { status: 503 });
    }
  },
};

# Code Mode adapter for the Python E-commerce MCP server

This folder is an **additional Cloudflare Worker**, not a replacement for the Python MCP server.
The Python SDK still owns all 12 tools and the backend HTTP client. The Worker registers
matching schemas, forwards individual tool calls over authenticated Streamable HTTP, and uses
Cloudflare's **official** `codeMcpServer()` and `DynamicWorkerExecutor` to publish a **single
model-facing `code` tool**.

Architecture:

```text
Codex/Cursor/other MCP client
    -- Authorization: Bearer CODEMODE_CLIENT_TOKEN -->
Cloudflare Code Mode Worker (/mcp)
    -- model-written JS executed in isolated Dynamic Worker -->
    -- Authorization: Bearer PYTHON_MCP_TOKEN -->
Python MCP (/mcp, protected localhost service + Tunnel)
    -- X-API-Key: STORE_API_KEY -->
Spring Boot store backend
```

## Before you begin

- **Cloudflare Workers Paid plan is required** for Dynamic Workers; this is not a Free plan feature as of November 2026. Dynamic Worker execution may incur usage charges. See [Cloudflare pricing](https://developers.cloudflare.com/dynamic-workers/pricing/).
- The Python server and Spring Boot backend must keep running on your machine or hosting VM.
- Use a stable **HTTPS** URL for the protected Python MCP server. A Cloudflare Tunnel to `127.0.0.1:8000` is one option; **do not expose the old unauthenticated `server.py`**.
- Node.js 22+, Python 3.14 for the provided `uv` project (the requirements-based Python implementation also works with compatible 3.11+ environments), and Cloudflare CLI access are needed.
- This package currently only exposes read-only seller operations. `get_order_details` returns customer PII; client access must be restricted to authorized sellers.

## 1. Start the protected Python MCP endpoint

From the **repository root**:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
openssl rand -hex 32
```

Edit `.env` and set `STORE_API_URL`, `STORE_API_KEY` (from your seller dashboard), and `MCP_UPSTREAM_TOKEN` (a fresh random 64-character hex token). Do not reuse your store API key as the MCP token.

If the public tunnel will use `mcp.example.com`, also set:

```dotenv
MCP_PUBLIC_HOST=mcp.example.com
MCP_PORT=8000
```

Run:

```bash
python src/ecommerce_mcp/http_server.py
```

The protected server listens **only on `127.0.0.1`**, default port 8000. It denies requests lacking the secret Bearer token and validates the Host header. This is the endpoint the Worker will call. The original `local_server.py` still runs over stdio.

## 2. Make Python reachable to Cloudflare

Use an existing stable HTTPS reverse proxy, or configure a **named Cloudflare Tunnel**. For example, after creating a Cloudflare Tunnel and DNS route for `mcp.example.com`, set the tunnel ingress to:

```yaml
ingress:
  - hostname: mcp.example.com
    service: http://127.0.0.1:8000
  - service: http_status:404
```

The tunnel's public hostname must match `MCP_PUBLIC_HOST`. Route only the protected Python HTTP server. Bearer validation is handled by the Python server; you may additionally place the hostname behind Cloudflare Access if you configure matching service-token credentials on the Worker.

The upstream URL supplied to the Worker must be `https://mcp.example.com/mcp` (not the Spring Boot API URL).

## 3. Deploy the Code Mode Worker

From `codemode-worker/`:

```bash
npm install
npx wrangler login
npx wrangler secret put CODEMODE_CLIENT_TOKEN
npx wrangler secret put PYTHON_MCP_TOKEN
npx wrangler secret put PYTHON_MCP_URL
npm run deploy
```

- `CODEMODE_CLIENT_TOKEN`: **another** `openssl rand -hex 32` token, supplied by the *AI client* to the Worker.
- `PYTHON_MCP_TOKEN`: the same value as `MCP_UPSTREAM_TOKEN` in your protected Python server.
- `PYTHON_MCP_URL`: `https://mcp.example.com/mcp`.

Keep the two tokens distinct. Do not put either in `wrangler.jsonc`, Git, screenshots, or client configs checked into source control. To test locally with Wrangler, copy `.dev.vars.example` to `.dev.vars` and fill its values; `.dev.vars` is ignored by Git.

## 4. Connect your MCP client

Use the endpoint output by Wrangler, ending in `/mcp`, and add the **client** Bearer token in your MCP client's remote HTTP configuration. Example format used by clients that support `headers`:

```json
{
  "mcpServers": {
    "ecommerce-codemode": {
      "url": "https://ecommerce-codemode-mcp.YOUR_SUBDOMAIN.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_CODEMODE_CLIENT_TOKEN"
      }
    }
  }
}
```

Keep the actual token out of version-controlled files. Clients have different MCP configuration formats: consult your client's current instructions. The returned MCP tool list should contain **one** tool named `code`.

Example code passed to that tool (the model generates this):

```js
async () => {
  const [orders, inventory] = await Promise.all([
    codemode.list_orders({ status: "PENDING", limit: 25 }),
    codemode.get_inventory_summary({ threshold: 3 }),
  ]);
  return {
    pendingOrders: orders.total_matching,
    outOfStockProducts: inventory.out_of_stock_count,
    lowStockProducts: inventory.low_stock_count,
  };
};
```

`get_order_details` can expose personal data. Avoid returning it in bulk from Code Mode.

## Testing

From the repository root:

```bash
pip install pytest pytest-asyncio
PYTHONPATH=src pytest -q
```

From `codemode-worker/`:

```bash
npm run check
npm run build  # needs npm install and a functional Wrangler toolchain
```

`npm run check` uses Node's built-in test runner and does not require npm dependencies. A valid Cloudflare account, deployed Worker, stable upstream hostname, and live Spring Boot backend are required to test **actual remote sandbox execution**. These cannot be simulated by the offline unit tests.

## Design limitations

- `codeMcpServer` generates TypeScript tool definitions and passes them to the model in the one tool description. With 12 tools, this reduces the number of model-facing tools and can reduce intermediate outputs; it does **not** make all tool schemas disappear or guarantee a fixed token reduction.
- Each forwarded operation establishes a short-lived MCP client connection to Python. If latency becomes important, consider a durable connection pattern.
- The Worker API schema lives in `src/definitions.js`; `tests/test_codemode_contract.py` checks it against the Python tool function signatures.
- Python remains the authoritative place for filtering, API key scopes, customer data handling, and business rules.
- **Cloudflare's Code Mode SDK is experimental**, and dependency upgrades should be tested before production deployment.

Official documentation: [Build a Code Mode MCP server](https://developers.cloudflare.com/agents/model-context-protocol/guides/build-codemode-mcp-server/) and [Code Mode API reference](https://developers.cloudflare.com/agents/tools/codemode/api-reference/).

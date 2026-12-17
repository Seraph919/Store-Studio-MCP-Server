"""Protected Streamable HTTP entrypoint for the Cloudflare Code Mode Worker.

Run with `python -m ecommerce_mcp.http_server` (PYTHONPATH=src) or
`python src/ecommerce_mcp/http_server.py`.
The existing `local_server.py` remains the stdio entrypoint.
"""

from __future__ import annotations

import hmac
import os

if __package__ in {"", None}:
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import uvicorn
from dotenv import load_dotenv
from mcp.server.transport_security import TransportSecuritySettings

from ecommerce_mcp.server import mcp


class UpstreamBearerAuth:
    """Small ASGI guard to prevent public direct calls to Python MCP tools."""

    def __init__(self, app, token: str):
        if not token or len(token) < 32:
            raise ValueError("MCP_UPSTREAM_TOKEN must contain at least 32 random characters")
        self.app = app
        self.expected_header = ("Bearer " + token).encode()

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            headers = dict(scope.get("headers", []))
            supplied = headers.get(b"authorization", b"")
            if len(supplied) > 4096 or not hmac.compare_digest(supplied, self.expected_header):
                await send({"type": "http.response.start", "status": 401,
                            "headers": [(b"content-type", b"text/plain"),
                                        (b"www-authenticate", b"Bearer")]})
                await send({"type": "http.response.body", "body": b"Unauthorized"})
                return
        await self.app(scope, receive, send)


def create_app():
    """Construct app once per process. Fail closed on missing auth configuration."""
    load_dotenv()
    token = os.environ.get("MCP_UPSTREAM_TOKEN", "")
    if len(token) < 32:
        raise ValueError("Set MCP_UPSTREAM_TOKEN to a random string of at least 32 characters")

    host = os.environ.get("MCP_HOST", "127.0.0.1").strip() or "127.0.0.1"
    allowed_hosts = ["127.0.0.1", "localhost", "[::1]", "127.0.0.1:*", "localhost:*", "[::1]:*"]
    if host == "0.0.0.0":
        allowed_hosts.extend(["mcp", "mcp:*"])
    public_host = os.environ.get("MCP_PUBLIC_HOST", "").strip().lower()
    if public_host:
        if ":" in public_host or "/" in public_host or " " in public_host or "." not in public_host:
            raise ValueError("MCP_PUBLIC_HOST must be a bare hostname, e.g. mcp.example.com")
        allowed_hosts.append(public_host)

    app = mcp.streamable_http_app(
        host=host,
        streamable_http_path="/mcp",
        stateless_http=True,
        json_response=True,
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=allowed_hosts,
            allowed_origins=[],
        ),
    )
    return UpstreamBearerAuth(app, token)


if __name__ == "__main__":
    host = os.environ.get("MCP_HOST", "127.0.0.1").strip() or "127.0.0.1"
    port = int(os.environ.get("MCP_PORT", "8000"))
    uvicorn.run(create_app(), host=host, port=port)

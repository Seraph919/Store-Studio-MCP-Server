"""Standalone ASGI auth tests. No Spring Boot backend is required."""
import httpx
import pytest

from ecommerce_mcp.http_server import UpstreamBearerAuth, create_app


@pytest.mark.asyncio
async def test_rejects_unauthenticated_requests():
    async def handler(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"success"})

    app = UpstreamBearerAuth(handler, "a" * 64)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://localhost") as client:
        assert (await client.post("/mcp")).status_code == 401
        assert (await client.post("/mcp", headers={"Authorization": "Bearer invalid"})).status_code == 401
        good = await client.post("/mcp", headers={"Authorization": "Bearer " + "a" * 64})
        assert good.status_code == 200
        assert good.text == "success"


def test_protected_http_server_requires_secret(monkeypatch):
    monkeypatch.delenv("MCP_UPSTREAM_TOKEN", raising=False)
    with pytest.raises(ValueError, match="MCP_UPSTREAM_TOKEN"):
        create_app()


def test_protected_http_server_validates_public_host(monkeypatch):
    monkeypatch.setenv("MCP_UPSTREAM_TOKEN", "a" * 64)
    monkeypatch.setenv("MCP_PUBLIC_HOST", "https://bad.host/path")
    with pytest.raises(ValueError, match="MCP_PUBLIC_HOST"):
        create_app()


@pytest.mark.asyncio
async def test_container_bind_host_allows_internal_service_host(monkeypatch):
    monkeypatch.setenv("MCP_UPSTREAM_TOKEN", "z" * 64)
    monkeypatch.setenv("MCP_HOST", "0.0.0.0")
    monkeypatch.delenv("MCP_PUBLIC_HOST", raising=False)
    app = create_app()
    headers = {
        "Authorization": "Bearer " + "z" * 64,
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    async with app.app.router.lifespan_context(app.app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://mcp:8000") as client:
            resp = await client.post("/mcp", headers=headers, json={
                "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
                    "protocolVersion": "2025-11-25", "capabilities": {},
                    "clientInfo": {"name": "contract-test", "version": "1.0"},
                },
            })
            assert resp.status_code == 200, resp.text

@pytest.mark.asyncio
async def test_authenticated_http_mcp_initializes_lists_and_calls_tool(monkeypatch):
    """Protocol-level HTTP integration test without a real backend or external cloud."""
    from ecommerce_mcp.models.schemas import Product
    from ecommerce_mcp.tools import products as products_mod

    class MockClient:
        async def __aenter__(self):
            return self
        async def __aexit__(self, *_):
            return None
        async def products(self):
            return [Product(id=42, name="Coffee cup", quantity=3)]

    monkeypatch.setattr(products_mod, "StoreClient", MockClient)
    monkeypatch.setenv("MCP_UPSTREAM_TOKEN", "z" * 64)
    monkeypatch.delenv("MCP_PUBLIC_HOST", raising=False)
    app = create_app()
    headers = {
        "Authorization": "Bearer " + "z" * 64,
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    async with app.app.router.lifespan_context(app.app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://127.0.0.1") as client:
            initialize = await client.post("/mcp", headers=headers, json={
                "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
                    "protocolVersion": "2025-11-25", "capabilities": {},
                    "clientInfo": {"name": "contract-test", "version": "1.0"},
                },
            })
            assert initialize.status_code == 200, initialize.text
            assert "result" in initialize.json()

            listing = await client.post("/mcp", headers=headers, json={
                "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {},
            })
            assert listing.status_code == 200, listing.text
            names = [tool["name"] for tool in listing.json()["result"]["tools"]]
            assert len(names) == 12
            assert "list_products" in names

            call = await client.post("/mcp", headers=headers, json={
                "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {
                    "name": "list_products", "arguments": {"limit": 10},
                },
            })
            assert call.status_code == 200, call.text
            result = call.json()["result"]
            text = str(result)
            assert "Coffee cup" in text
            assert "42" in text

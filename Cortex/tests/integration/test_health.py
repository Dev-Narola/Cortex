import pytest
from httpx import AsyncClient

from src.observability.interface.rest import routes


@pytest.fixture
def dependencies(monkeypatch):
    def set_state(*, database: bool, redis: bool):
        def ping_database():
            if not database:
                raise ConnectionError("down")

        async def ping_redis():
            return redis

        monkeypatch.setattr(routes, "_ping_database", ping_database)
        monkeypatch.setattr(routes.redis_client, "ping", ping_redis)

    return set_state


@pytest.mark.asyncio
async def test_liveness_ignores_dependencies(client: AsyncClient, dependencies):
    dependencies(database=False, redis=False)
    response = await client.get("/health")
    assert (response.status_code, response.json()) == (200, {"status": "ok"})


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("database", "redis", "expected"), [(True, True, 200), (False, True, 503), (True, False, 503)]
)
async def test_readiness_needs_both(client: AsyncClient, dependencies, database, redis, expected):
    dependencies(database=database, redis=redis)
    response = await client.get("/health/ready")
    assert response.status_code == expected
    checks = response.json()["checks"]
    assert (checks["database"] == "ok", checks["redis"] == "ok") == (database, redis)


@pytest.mark.asyncio
async def test_status_reports_the_running_version(client: AsyncClient, dependencies, monkeypatch):
    dependencies(database=True, redis=True)
    monkeypatch.setenv("CORTEX_IMAGE_TAG", "abc123")
    body = (await client.get("/system/status")).json()
    assert (body["status"], body["git_sha"]) == ("healthy", "abc123")


@pytest.mark.asyncio
async def test_requests_are_counted_by_route_template(client: AsyncClient):
    await client.get("/api/v1/documents/8f3b7d1e-0000-0000-0000-000000000000")
    response = await client.get("/metrics")
    assert "text/plain" in response.headers["content-type"]
    assert 'route="/api/v1/documents/{document_id}"' in response.text
    assert "8f3b7d1e" not in response.text

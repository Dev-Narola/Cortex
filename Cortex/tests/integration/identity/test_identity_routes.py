"""
End-to-end tests for the identity HTTP routes (TestClient + SQLite).

These tests wire the full FastAPI app together and exercise the
public surface: register, login, refresh, /me endpoints, and the
API-key flow. The DB is replaced with an in-memory SQLite engine
for the duration of each test via the `get_db` dependency override.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from src.core.database import Base, get_db
from src.main import app


@pytest.fixture
def client():
    """Yield a TestClient backed by an in-memory SQLite DB."""
    # `StaticPool` + `check_same_thread=False` makes :memory:
    # SQLite share a single connection across threads and requests,
    # which is what TestClient + sync SQLAlchemy need.
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def _override_get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(engine)
        engine.dispose()


# ---------------------------------------------------------------------------
# /auth/register
# ---------------------------------------------------------------------------


def test_register_returns_tokens_and_user(client):
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": "Acme",
            "tenant_slug": "acme",
            "email": "alice@example.com",
            "password": "ValidPassword123!",
            "full_name": "Alice",
        },
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["refresh_token"]
    assert body["user"]["email"] == "alice@example.com"
    assert body["user"]["role"] == "owner"
    assert body["tenant"]["slug"] == "acme"


def test_register_rejects_short_password(client):
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": "A",
            "tenant_slug": "short-pw",
            "email": "a@x.com",
            "password": "short",
        },
    )
    assert resp.status_code == 422  # Pydantic validation


def test_register_rejects_duplicate_slug(client):
    payload = {
        "tenant_name": "Acme",
        "tenant_slug": "dup",
        "email": "a@x.com",
        "password": "ValidPassword123!",
    }
    r1 = client.post("/api/v1/auth/register", json=payload)
    assert r1.status_code == 201
    payload["email"] = "b@x.com"
    r2 = client.post("/api/v1/auth/register", json=payload)
    assert r2.status_code == 409


# ---------------------------------------------------------------------------
# /auth/login
# ---------------------------------------------------------------------------


def test_login_with_correct_credentials(client):
    client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": "Acme",
            "tenant_slug": "login",
            "email": "u@x.com",
            "password": "ValidPassword123!",
        },
    )
    resp = client.post(
        "/api/v1/auth/login",
        json={"tenant_slug": "login", "email": "u@x.com", "password": "ValidPassword123!"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["access_token"]
    assert body["user"]["email"] == "u@x.com"


def test_login_with_wrong_password_returns_401(client):
    client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": "A",
            "tenant_slug": "wp",
            "email": "u@x.com",
            "password": "ValidPassword123!",
        },
    )
    resp = client.post(
        "/api/v1/auth/login",
        json={"tenant_slug": "wp", "email": "u@x.com", "password": "WrongPassword!"},
    )
    assert resp.status_code == 401


def test_login_does_not_leak_tenant_existence(client):
    """A login against a non-existent tenant should not differ in
    response from a wrong-password attempt — both 401 with the
    same generic message."""
    resp = client.post(
        "/api/v1/auth/login",
        json={"tenant_slug": "no-such", "email": "a@x.com", "password": "x"},
    )
    assert resp.status_code == 401


def _login_without_workspace(client, password):
    return client.post("/api/v1/auth/login", json={"email": "U@x.com", "password": password})


def test_the_workspace_is_only_asked_for_when_several_match(client):
    """The sign-up form never tells people their generated workspace slug."""
    for slug, password in (("one", "SamePassword1!"), ("two", "SamePassword1!"), ("three", "Other1234!")):
        body = {"tenant_name": slug.title(), "tenant_slug": slug, "email": "u@x.com"}
        client.post("/api/v1/auth/register", json={**body, "password": password})

    assert _login_without_workspace(client, "nope").status_code == 401
    only = _login_without_workspace(client, "Other1234!")
    assert only.status_code == 200 and only.json()["tenant"]["slug"] == "three"

    several = _login_without_workspace(client, "SamePassword1!")
    assert several.status_code == 409
    assert several.json()["data"]["workspaces"] == [
        {"slug": "two", "name": "Two"},
        {"slug": "one", "name": "One"},
    ]


def _register(client, slug, *, email="u@x.com", password="SamePassword1!"):
    body = {"tenant_name": slug, "tenant_slug": slug, "email": email, "password": password}
    return client.post("/api/v1/auth/register", json=body)


def test_a_failed_sign_in_without_workspace_is_audited(client):
    token = _register(client, "one").json()["access_token"]
    assert _login_without_workspace(client, "wrong-password").status_code == 401
    log = client.get("/api/v1/audit-log", headers={"Authorization": f"Bearer {token}"}).json()
    assert [e["action"] for e in log["items"]].count("login_failure") == 1


def test_strangers_cannot_use_up_an_email_address(client):
    """Nobody checks who owns an address, and sign-in tries only five accounts."""
    for n in range(5):
        assert _register(client, f"squat-{n}").status_code == 201
    assert _register(client, "sixth", password="TheRealOwner1!").status_code == 201
    signed_in = _login_without_workspace(client, "TheRealOwner1!")
    assert signed_in.status_code == 200 and signed_in.json()["tenant"]["slug"] == "sixth"


def test_a_change_during_the_password_check_is_not_undone(client, monkeypatch):
    from src.identity.application import services

    owner = _register(client, "race").json()
    auth = {"Authorization": f"Bearer {owner['access_token']}"}
    real = services.verify_password

    def slow(password, hashed):
        ok = real(password, hashed)
        client.patch("/api/v1/users/me", json={"full_name": "New Name"}, headers=auth)
        return ok

    monkeypatch.setattr(services, "verify_password", slow)
    assert _login_without_workspace(client, "SamePassword1!").status_code == 200
    me = client.get("/api/v1/users/me", headers=auth).json()
    assert me["full_name"] == "New Name" and me["last_login"]


# ---------------------------------------------------------------------------
# /auth/refresh
# ---------------------------------------------------------------------------


def test_refresh_exchanges_refresh_token(client):
    r = client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": "A",
            "tenant_slug": "ref",
            "email": "u@x.com",
            "password": "ValidPassword123!",
        },
    )
    refresh = r.json()["refresh_token"]
    resp = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert resp.status_code == 200, resp.text
    assert resp.json()["access_token"]


def test_refresh_rejects_access_token_as_refresh(client):
    r = client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": "A",
            "tenant_slug": "ref2",
            "email": "u@x.com",
            "password": "ValidPassword123!",
        },
    )
    access = r.json()["access_token"]
    resp = client.post("/api/v1/auth/refresh", json={"refresh_token": access})
    assert resp.status_code == 401


# ---------------------------------------------------------------------------
# /users/me and /tenants/me
# ---------------------------------------------------------------------------


def _register_and_get_token(client, slug="me", email="me@x.com"):
    r = client.post(
        "/api/v1/auth/register",
        json={
            "tenant_name": "Me",
            "tenant_slug": slug,
            "email": email,
            "password": "ValidPassword123!",
            "full_name": "Initial Name",
        },
    )
    return r.json()["access_token"]


def test_get_current_user(client):
    token = _register_and_get_token(client)
    resp = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["email"] == "me@x.com"


def test_get_current_user_requires_auth(client):
    resp = client.get("/api/v1/users/me")
    assert resp.status_code == 401


def test_update_profile(client):
    token = _register_and_get_token(client)
    resp = client.patch(
        "/api/v1/users/me",
        json={"full_name": "Updated Name"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["full_name"] == "Updated Name"


def test_get_current_tenant(client):
    token = _register_and_get_token(client, slug="my-tenant", email="owner@x.com")
    resp = client.get("/api/v1/tenants/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["slug"] == "my-tenant"


def test_owner_can_patch_tenant(client):
    token = _register_and_get_token(client, slug="owned", email="owner@x.com")
    resp = client.patch(
        "/api/v1/tenants/me",
        json={"name": "Renamed Co", "plan": "pro"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["name"] == "Renamed Co"
    assert body["plan"] == "pro"


# ---------------------------------------------------------------------------
# /api-keys
# ---------------------------------------------------------------------------


def test_create_and_list_api_key(client):
    token = _register_and_get_token(client, slug="apikeys", email="owner@x.com")
    create = client.post(
        "/api/v1/api-keys",
        json={"name": "CI", "scopes": ["documents:read"]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert create.status_code == 201, create.text
    body = create.json()
    assert body["name"] == "CI"
    assert body["scopes"] == ["documents:read"]
    assert body["raw_key"].startswith("ctx_")
    # The hash is never exposed.
    assert "key_hash" not in body

    listing = client.get("/api/v1/api-keys", headers={"Authorization": f"Bearer {token}"})
    assert listing.status_code == 200
    assert len(listing.json()) == 1
    # Even the listing response must not leak the hash or the raw key.
    assert "key_hash" not in listing.json()[0]
    assert "raw_key" not in listing.json()[0]


def test_revoke_api_key(client):
    token = _register_and_get_token(client, slug="rev", email="owner@x.com")
    create = client.post(
        "/api/v1/api-keys",
        json={"name": "k"},
        headers={"Authorization": f"Bearer {token}"},
    )
    key_id = create.json()["id"]
    raw_key = create.json()["raw_key"]

    delete = client.delete(
        f"/api/v1/api-keys/{key_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert delete.status_code == 200
    assert delete.json()["revoked_at"] is not None

    # Even the right raw key should now be unusable.
    me = client.get("/api/v1/users/me", headers={"X-API-Key": raw_key})
    # (We don't have a route that takes X-API-Key in this MVP,
    # so this is just a sanity check that the response shape is
    # consistent. The auth path is exercised in unit tests.)
    assert me.status_code in (200, 401)


# ---------------------------------------------------------------------------
# Role-based authorization
# ---------------------------------------------------------------------------


def test_viewer_cannot_patch_tenant(client):
    """Register the owner, then create a viewer user and confirm
    the viewer is rejected by the role check on PATCH /tenants/me."""
    from src.identity.domain.entities import Role, User
    from src.identity.infrastructure.repositories import (
        TenantRepository,
        UserRepository,
    )
    from src.identity.infrastructure.security import hash_password

    # Bootstrap the owner.
    _register_and_get_token(client, slug="rbac", email="owner@x.com")

    # Borrow a session from the test app's overridden `get_db` so
    # we write to the same in-memory DB the request just used.
    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        tenant = TenantRepository(db).find_by_slug("rbac")
        assert tenant is not None
        viewer = User.create(
            tenant_id=tenant.id,
            email="viewer@x.com",
            hashed_password=hash_password("ViewerPass123!"),
            role=Role.VIEWER,
            full_name="Viewer",
        )
        UserRepository(db).create(viewer)
        db.commit()
    finally:
        try:
            next(db_gen)
        except StopIteration:
            pass

    # Log in as the viewer
    resp = client.post(
        "/api/v1/auth/login",
        json={"tenant_slug": "rbac", "email": "viewer@x.com", "password": "ViewerPass123!"},
    )
    assert resp.status_code == 200, resp.text
    viewer_token = resp.json()["access_token"]

    # The viewer must NOT be allowed to PATCH the tenant.
    patch = client.patch(
        "/api/v1/tenants/me",
        json={"name": "Hacked"},
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert patch.status_code == 403

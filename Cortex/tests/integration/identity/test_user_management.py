"""Invites, roles, and RBAC end to end (FR-ID-02 / US-1)."""

from __future__ import annotations

import pytest
from fastapi import Depends

from src.ingestion.application.services import CreateDocumentService
from src.ingestion.infrastructure.storage import LocalStorage
from src.ingestion.interface.rest.routes import (
    get_create_document_service,
    get_document_repository,
    get_s3_storage,
)
from src.main import app
from tests.integration.identity.test_identity_routes import (  # noqa: F401 - fixture
    _register_and_get_token,
    client,
)

PASSWORD = "ValidPassword123!"


@pytest.fixture
def api(client):  # noqa: F811 - pytest fixture injection
    storage = LocalStorage()
    app.dependency_overrides[get_s3_storage] = lambda: storage
    app.dependency_overrides[get_create_document_service] = (
        lambda repo=Depends(get_document_repository): CreateDocumentService(repo, storage)
    )
    return client


def _h(token):
    return {"Authorization": f"Bearer {token}"}


def _invite(c, token, email, role):
    return c.post("/api/v1/users/invite", json={"email": email, "role": role}, headers=_h(token))


def _join(c, owner_token, email, role) -> tuple[str, str]:
    r = _invite(c, owner_token, email, role)
    assert r.status_code == 201, r.text
    r = c.post("/api/v1/auth/accept-invite", json={"token": r.json()["invite_token"], "password": PASSWORD})
    assert r.status_code == 201, r.text
    return r.json()["access_token"], r.json()["user"]["id"]


def test_invite_accept_and_role(api):
    owner = _register_and_get_token(api)
    member, _ = _join(api, owner, "m@x.com", "member")
    me = api.get("/api/v1/users/me", headers=_h(member)).json()
    assert me["role"] == "member" and me["email"] == "m@x.com"
    emails = [u["email"] for u in api.get("/api/v1/users", headers=_h(owner)).json()]
    assert "m@x.com" in emails


def test_only_owner_admin_invite_and_only_owner_grants_admin(api):
    owner = _register_and_get_token(api)
    admin, _ = _join(api, owner, "a@x.com", "admin")
    member, _ = _join(api, owner, "m@x.com", "member")
    assert _invite(api, member, "z@x.com", "viewer").status_code == 403
    assert _invite(api, admin, "z@x.com", "admin").status_code == 403
    assert _invite(api, admin, "z@x.com", "viewer").status_code == 201


def test_an_admin_cannot_manage_another_admin(api):
    owner = _register_and_get_token(api)
    admin, admin_id = _join(api, owner, "a@x.com", "admin")
    _, other_id = _join(api, owner, "b@x.com", "admin")
    for change in ({"role": "viewer"}, {"is_active": False}):
        assert api.patch(f"/api/v1/users/{other_id}", json=change, headers=_h(admin)).status_code == 403
    reset = f"/api/v1/users/{other_id}/password-reset"
    assert api.post(reset, headers=_h(admin)).status_code == 403
    assert api.post(reset, headers=_h(owner)).status_code in (200, 201)
    own = api.patch(f"/api/v1/users/{admin_id}", json={"role": "viewer"}, headers=_h(admin))
    assert own.status_code == 200


def test_viewer_can_read_but_not_upload_or_delete(api):
    owner = _register_and_get_token(api)
    viewer, _ = _join(api, owner, "v@x.com", "viewer")
    doc = api.post(
        "/api/v1/documents",
        files={"file": ("a.txt", b"hello", "text/plain")},
        headers=_h(owner),
    ).json()["id"]
    assert api.get(f"/api/v1/documents/{doc}", headers=_h(viewer)).status_code == 200
    assert api.delete(f"/api/v1/documents/{doc}", headers=_h(viewer)).status_code == 403
    upload = api.post(
        "/api/v1/documents", files={"file": ("b.txt", b"x", "text/plain")}, headers=_h(viewer)
    )
    assert upload.status_code == 403


def test_last_owner_cannot_be_demoted(api):
    owner = _register_and_get_token(api)
    owner_id = api.get("/api/v1/users/me", headers=_h(owner)).json()["id"]
    r = api.patch(f"/api/v1/users/{owner_id}", json={"role": "admin"}, headers=_h(owner))
    assert r.status_code == 409
    _, other_id = _join(api, owner, "o2@x.com", "member")
    assert api.patch(f"/api/v1/users/{other_id}", json={"role": "owner"}, headers=_h(owner)).status_code == 200
    assert api.patch(f"/api/v1/users/{owner_id}", json={"role": "admin"}, headers=_h(owner)).status_code == 200


def test_deactivated_user_is_locked_out(api):
    owner = _register_and_get_token(api)
    member, member_id = _join(api, owner, "m@x.com", "member")
    assert api.patch(f"/api/v1/users/{member_id}", json={"is_active": False}, headers=_h(owner)).status_code == 200
    assert api.get("/api/v1/users/me", headers=_h(member)).status_code == 401


def test_invite_token_is_single_use_and_not_an_access_token(api):
    owner = _register_and_get_token(api)
    token = _invite(api, owner, "m@x.com", "member").json()["invite_token"]
    assert api.get("/api/v1/users/me", headers=_h(token)).status_code == 401
    body = {"token": token, "password": PASSWORD}
    assert api.post("/api/v1/auth/accept-invite", json=body).status_code == 201
    assert api.post("/api/v1/auth/accept-invite", json=body).status_code == 409


def test_cannot_manage_another_tenants_users(api):
    a_owner = _register_and_get_token(api, slug="acme", email="a@a.com")
    _, a_member = _join(api, a_owner, "m@a.com", "member")
    b_owner = _register_and_get_token(api, slug="beta", email="b@b.com")
    assert api.patch(f"/api/v1/users/{a_member}", json={"role": "viewer"}, headers=_h(b_owner)).status_code == 404
    assert "m@a.com" not in str(api.get("/api/v1/users", headers=_h(b_owner)).json())


def _login(c, email, password):
    return c.post(
        "/api/v1/auth/login", json={"tenant_slug": "me", "email": email, "password": password}
    )


def test_admin_issued_password_reset_is_single_use(api):
    owner = _register_and_get_token(api)
    admin, _ = _join(api, owner, "a@x.com", "admin")
    _, member_id = _join(api, owner, "m@x.com", "member")

    r = api.post(f"/api/v1/users/{member_id}/password-reset", headers=_h(admin))
    assert r.status_code == 201, r.text
    assert r.json()["expires_in"] == 3600
    token = r.json()["reset_token"]

    new = "BrandNewPassword456!"
    assert api.post("/api/v1/auth/reset-password", json={"token": token, "password": new}).status_code == 204
    assert _login(api, "m@x.com", new).status_code == 200
    assert _login(api, "m@x.com", PASSWORD).status_code == 401
    # The link stops working once the password has changed.
    r = api.post("/api/v1/auth/reset-password", json={"token": token, "password": "AnotherOne789!"})
    assert r.status_code == 401


def test_password_reset_role_rules(api):
    owner = _register_and_get_token(api)
    admin, _ = _join(api, owner, "a@x.com", "admin")
    member, member_id = _join(api, owner, "m@x.com", "member")
    owner_id = api.get("/api/v1/users/me", headers=_h(owner)).json()["id"]

    # Admins can't reset an owner; members can't issue resets at all.
    assert api.post(f"/api/v1/users/{owner_id}/password-reset", headers=_h(admin)).status_code == 403
    assert api.post(f"/api/v1/users/{member_id}/password-reset", headers=_h(member)).status_code == 403
    # Other token types are rejected by the redeem endpoint.
    r = api.post("/api/v1/auth/reset-password", json={"token": owner, "password": "Whatever123!"})
    assert r.status_code == 401


@pytest.mark.parametrize("path", ["/api/v1/usage/events", "/api/v1/audit-log"])
def test_cost_and_audit_history_are_for_admins_only(api, path):
    owner = _register_and_get_token(api)
    member, _ = _join(api, owner, "m@x.com", "member")
    assert api.get(path, headers=_h(member)).status_code == 403
    assert api.get(path, headers=_h(owner)).status_code == 200

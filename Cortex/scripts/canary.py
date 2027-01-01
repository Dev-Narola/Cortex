"""
Ask production one real question and exit 1 if it can't answer.

    docker exec cortex-api python scripts/canary.py https://<your-server>

Run on a schedule by .github/workflows/canary.yml; a failed run emails the
repository owner. It covers what /health/ready must not (a provider outage
would take the whole app out of rotation): upload -> S3 -> worker -> embedding
API -> search -> streamed chat with a citation, all through the public URL.

It acts as a dedicated ``cortex-canary`` tenant. Its token is signed here and
lasts 15 minutes, so there is no password to store or leak. The document and
the conversation are deleted at the end of every run.
"""

from __future__ import annotations

import asyncio
import secrets
import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts.smoke_e2e import API, DOC, chat, check, clean_up, failures, wait_indexed  # noqa: E402
from src.core.database import SessionLocal  # noqa: E402
from src.identity.infrastructure.models import TenantModel, UserModel  # noqa: E402
from src.identity.infrastructure.security import create_access_token, hash_password  # noqa: E402

SLUG = "cortex-canary"


def canary_token() -> str:
    now = datetime.now(UTC)
    with SessionLocal() as db:
        tenant = db.query(TenantModel).filter_by(slug=SLUG).one_or_none()
        if tenant is None:
            tenant = TenantModel(name="Canary", slug=SLUG, created_at=now, updated_at=now)
            tenant.users = [UserModel(
                email="canary@example.com", role="member", created_at=now, updated_at=now,
                password_hash=hash_password(secrets.token_hex(32)),  # nobody knows it
            )]
            db.add(tenant)
            db.commit()
        return create_access_token(
            str(tenant.users[0].id),
            extra_claims={"tenant_id": str(tenant.id), "role": "member"},
            expires_delta=timedelta(minutes=15),
        )


def main() -> int:
    token = canary_token()
    created: list[tuple[str, dict]] = []
    with httpx.Client(timeout=60, headers={"Authorization": f"Bearer {token}"}) as c:
        try:
            upload = c.post(f"{API}/documents", files={
                "file": (f"canary-{uuid.uuid4().hex[:8]}.txt", DOC.encode(), "text/plain")})
            if not check("upload accepted", upload.status_code == 202, str(upload.status_code)):
                return 1
            doc_id = upload.json()["id"]
            created.append((f"documents/{doc_id}", {}))
            status = wait_indexed(c, dict(c.headers), doc_id)
            if not check("document indexed (storage, worker, embedding API)", status == "indexed", status):
                return 1
            conversation = c.post(f"{API}/conversations", json={"title": "canary"}).json()["id"]
            created.append((f"conversations/{conversation}", {}))
            answer, citations, _ = asyncio.run(chat(token, conversation))
            check("chat answers from the document (LLM)", "PERIWINKLE" in answer.upper(), answer[:200])
            check("chat cites the document (search)", any(x["document_id"] == doc_id for x in citations))
        finally:
            clean_up(c, created)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

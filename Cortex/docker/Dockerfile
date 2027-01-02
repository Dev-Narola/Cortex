# One image for both roles: scripts/start.sh takes "api" or "worker".
# Every dependency has a ready-made wheel, so no compiler is needed.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TZ=UTC

# curl: the container health check. tini: passes SIGTERM on and reaps child processes.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl tini \
    && rm -rf /var/lib/apt/lists/*

# docker-compose.prod.yml names the same id.
RUN groupadd --system --gid 10001 cortex \
    && useradd --system --uid 10001 --gid cortex --create-home --shell /usr/sbin/nologin cortex

WORKDIR /app

# Before the source, so a code change does not install everything again.
# constraints.txt holds the exact versions CI tested.
COPY pyproject.toml README.md constraints.txt ./
RUN pip install --no-cache-dir -c constraints.txt .

# The embedding model (ADR-0034), before the source so that a normal deploy does
# not download it again. At run time the app never needs the network for it.
ENV HF_HOME=/opt/models
COPY src/embedding/infrastructure/providers/local.py /tmp/local.py
RUN python /tmp/local.py && chmod -R a+rX /opt/models
ENV HF_HUB_OFFLINE=1

COPY src ./src
COPY scripts ./scripts
COPY alembic.ini ./
COPY alembic ./alembic

USER cortex
EXPOSE 8000

ENTRYPOINT ["tini", "--", "bash", "/app/scripts/start.sh"]
CMD ["api"]

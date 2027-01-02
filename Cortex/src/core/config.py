"""Every setting the application reads, from the environment or ``.env``.

Variables only the shell or compose reads (``POSTGRES_PASSWORD``,
``API_WORKERS``, ...) are documented in ``.env.example`` instead.
"""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ``extra="ignore"``: a retired key in an old .env must not stop the boot.
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Application
    APP_NAME: str = "Cortex"
    APP_VERSION: str = "0.1.0"
    APP_DESCRIPTION: str = "Multi-tenant AI Knowledge and Agent Platform"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"
    LOG_FORMAT: str = ""
    HEALTH_CHECK_TIMEOUT: float = 5.0

    # Auth
    SECRET_KEY: str = "change-me-in-development"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    PASSWORD_BCRYPT_ROUNDS: int = 12

    # Behind nginx
    CORS_ALLOWED_ORIGINS: str = "*"
    CORS_ALLOW_CREDENTIALS: bool = True
    CORS_ALLOW_METHODS: str = "*"
    CORS_ALLOW_HEADERS: str = "*"
    TRUSTED_HOSTS: str = "*"
    BEHIND_PROXY: bool = True
    TRUSTED_PROXY_CIDRS: str = "10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"

    # Limits. A ``tenant_limits`` row overrides the tenant defaults, an API key's
    # ``rate_limit_per_min`` the key default. 0 turns a limit off.
    TENANT_REQUESTS_PER_MINUTE: int = 600
    API_KEY_REQUESTS_PER_MINUTE: int = 120
    LOGIN_ATTEMPTS_PER_MINUTE: int = 10
    CHAT_MESSAGES_PER_MINUTE: int = 20  # per user
    TENANT_AGENT_RUNS_PER_HOUR: int = 100
    MAX_DOCUMENT_SIZE_BYTES: int = 10 * 1024 * 1024

    # Postgres and Redis. The API holds up to twice
    # DB_POOL_SIZE + DB_MAX_OVERFLOW connections: a sync and an async pool.
    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/app"
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 5
    DB_POOL_TIMEOUT_SECONDS: int = 30
    DB_POOL_RECYCLE_SECONDS: int = 1800
    REDIS_URL: str = "redis://localhost:6379/0"

    # Object storage (S3 or compatible). No bucket: in memory, tests only.
    S3_ENDPOINT: str | None = None
    S3_REGION: str = "us-east-1"
    S3_BUCKET: str | None = None
    S3_ACCESS_KEY: str | None = None
    S3_SECRET_KEY: str | None = None

    # Ingestion worker
    ARQ_MAX_JOBS: int = 2
    ARQ_JOB_TIMEOUT_SECONDS: int = 300
    ARQ_MAX_TRIES: int = 4
    ARQ_KEEP_RESULT_SECONDS: int = 3600

    # Chat model: ``openai`` or ``nvidia`` (NIM, OpenAI-compatible)
    LLM_PROVIDER: str = "openai"
    LLM_MODEL: str = "gpt-4o-mini"  # with LLM_PROVIDER=openai
    LLM_TEMPERATURE: float = 0.2
    LLM_TIMEOUT: float = 60.0
    LLM_MAX_TOKENS: int = 1024
    # Tokens Cortex may spend on one prompt, not the model's maximum: older
    # chat turns are summarised once history no longer fits.
    LLM_CONTEXT_WINDOW_TOKENS: int = 16_000
    LLM_RESERVATION_TOKENS: int = 4_000
    OPENAI_API_KEY: str | None = None

    NVIDIA_API_KEY: str | None = None
    NVIDIA_BASE_URL: str = "https://integrate.api.nvidia.com/v1"
    # NVIDIA switches free models off without much notice (ADR-0032). Change the
    # names here, not in the server's .env, so a deploy is enough.
    NVIDIA_MODEL: str = "qwen/qwen4-35b-a3b"
    # Hidden reasoning tokens count against max_tokens, so more effort can cut
    # an answer off. "" for models that reject the parameter.
    NVIDIA_REASONING_EFFORT: str = "low"

    # Embeddings: ``local`` (a small model on this machine, ADR-0034) or ``openai``.
    # The width must equal the ``document_chunks.embedding`` column (checked at
    # startup), and a new model means re-embedding every chunk: scripts/reembed.py.
    EMBEDDING_PROVIDER: str = "local"
    EMBEDDING_MODEL: str = "text-embedding-3-large"  # with EMBEDDING_PROVIDER=openai
    EMBEDDING_DIMENSIONS: int = 384
    EMBEDDING_BATCH_SIZE: int = 100
    EMBEDDING_TIMEOUT: float = 30.0
    EMBEDDING_MAX_RETRIES: int = 3
    # For one search, retries included. After that it uses keywords only.
    QUERY_EMBEDDING_TIMEOUT: float = 5.0
    # Query vectors from OpenAI only. One takes about 8 KB of the 64 MB that Redis shares
    # with the job queue, and a full Redis refuses new jobs.
    EMBEDDING_CACHE_TTL_SECONDS: int = 60 * 60

    # Search: each retriever's top 50 -> 30 fused -> 10 reranked -> 5
    VECTOR_TOP_K: int = 50
    KEYWORD_TOP_K: int = 50
    FUSION_TOP_K: int = 30
    RERANK_TOP_K: int = 10
    FINAL_TOP_K: int = 5
    RRF_K: int = 60
    HNSW_EF_SEARCH: int = 40
    # ``llm``: one chat-model call scores the candidates. ``identity``: keep
    # the fused order.
    RERANKER_PROVIDER: str = "llm"
    RERANKER_TIMEOUT: float = 15.0
    SEARCH_RESULT_CACHE_TTL_SECONDS: int = 60 * 5


settings = Settings()


def validate_runtime_settings(s: Settings = settings) -> None:
    """Fail at startup on configuration that would corrupt data, weaken auth or
    leave the app healthy but unable to answer."""
    from src.ingestion.infrastructure.models import EMBEDDING_DIM

    if s.EMBEDDING_DIMENSIONS != EMBEDDING_DIM:
        raise RuntimeError(
            f"EMBEDDING_DIMENSIONS={s.EMBEDDING_DIMENSIONS} but the embedding column is "
            f"halfvec({EMBEDDING_DIM}); vectors would be rejected. Fix the env or migrate."
        )
    if s.EMBEDDING_PROVIDER.lower() not in {"local", "openai"}:
        raise RuntimeError(f"EMBEDDING_PROVIDER={s.EMBEDDING_PROVIDER} is not supported: local or openai.")
    if s.ENVIRONMENT.lower() == "production":
        if s.SECRET_KEY == "change-me-in-development" or len(s.SECRET_KEY) < 32:
            raise RuntimeError("SECRET_KEY must be set to >= 32 random characters in production.")
        if "*" in s.CORS_ALLOWED_ORIGINS:
            raise RuntimeError("CORS_ALLOWED_ORIGINS must name the web app's origins in production.")
        if s.DEBUG:
            raise RuntimeError("DEBUG must be false in production.")
        for provider in {s.LLM_PROVIDER.lower(), s.EMBEDDING_PROVIDER.lower()} - {"local"}:
            if not getattr(s, f"{provider.upper()}_API_KEY", None):
                raise RuntimeError(f"{provider.upper()}_API_KEY must be set: a provider uses it.")

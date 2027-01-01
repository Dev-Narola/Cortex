import logging
from contextlib import asynccontextmanager
from time import time

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from .api import api_router, ws_router
from .core.config import settings, validate_runtime_settings
from .core.logging import configure_logging
from .core.middleware import (
    LoggingMiddleware,
    TracingMiddleware,
)
from .core.redis_client import close_redis, init_redis
from .knowledge_graph.interface.graphql.schema import graphql_router
from .observability.infrastructure.otel import (
    configure_tracing,
    shutdown_tracing,
)
from .observability.interface.rest.routes import router as health_router
from .shared.exceptions import BaseAppException

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging()
    validate_runtime_settings()
    configure_tracing(component="api")

    start_time = time()
    logger.info("Starting up the application...")
    await init_redis()
    try:
        yield
    finally:
        await close_redis()
        shutdown_tracing()
        end_time = time()
        logger.info(
            "Shutting down the application... Total uptime: %.2f seconds",
            end_time - start_time,
        )


app = FastAPI(
    debug=settings.DEBUG,
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=settings.APP_DESCRIPTION,
    lifespan=lifespan,
)


# The "*" defaults are for local use only: production must set its own hosts and
# origins.
def _split_csv(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


_trusted_hosts = _split_csv(settings.TRUSTED_HOSTS) or ["*"]
app.add_middleware(TrustedHostMiddleware, allowed_hosts=_trusted_hosts)

_cors_origins = _split_csv(settings.CORS_ALLOWED_ORIGINS) or ["*"]
_cors_methods = _split_csv(settings.CORS_ALLOW_METHODS) or ["*"]
_cors_headers = _split_csv(settings.CORS_ALLOW_HEADERS) or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=settings.CORS_ALLOW_CREDENTIALS,
    allow_methods=_cors_methods,
    allow_headers=_cors_headers,
    # Without this the browser hides it from the web app, which counts down with it.
    expose_headers=["Retry-After"],
)

# The last one added runs first: the proxy headers come before tracing and logging,
# which record the client's address.
app.add_middleware(LoggingMiddleware)
app.add_middleware(TracingMiddleware)

# Only a proxy in TRUSTED_PROXY_CIDRS may tell us the client's address.
if settings.BEHIND_PROXY:
    from src.core.middleware import ProxyHeadersMiddleware

    _trusted_proxies = _split_csv(settings.TRUSTED_PROXY_CIDRS) or ["127.0.0.1"]
    app.add_middleware(ProxyHeadersMiddleware, trusted_hosts=_trusted_proxies)


def _error_payload(exc: BaseAppException) -> dict:
    return {
        "code": exc.code,
        "message": exc.message,
        "data": exc.data or {},
    }


@app.exception_handler(BaseAppException)
async def _app_exception_handler(_: Request, exc: BaseAppException) -> JSONResponse:
    if exc.code >= 500:
        logger.error("%s: %s", type(exc).__name__, exc.message, exc_info=exc)
    return JSONResponse(status_code=exc.code, content=_error_payload(exc))


@app.exception_handler(HTTPException)
async def _http_exception_handler(_: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail if isinstance(exc.detail, dict) else {"message": exc.detail}
    body = {"code": exc.status_code, "message": detail["message"], "data": detail.get("data")}
    return JSONResponse(status_code=exc.status_code, content=body, headers=exc.headers)


@app.exception_handler(RequestValidationError)
async def _validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    # Without the refused values: one of them may be a password.
    fields = [{"field": ".".join(map(str, e["loc"][1:])), "message": e["msg"]} for e in exc.errors()]
    message = "; ".join(f"{f['field']}: {f['message']}".removeprefix(": ") for f in fields)
    return JSONResponse(
        status_code=422, content={"code": 422, "message": message, "data": {"fields": fields}}
    )


@app.get("/")
async def root():
    return {"message": "Welcome to Cortex API"}


app.include_router(health_router)
app.include_router(api_router, prefix=settings.API_V1_PREFIX, tags=["API"])
app.include_router(ws_router)

app.include_router(graphql_router, prefix="/graphql", tags=["GraphQL"])


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error("Unhandled exception: %s", exc, exc_info=exc)
    # This response is made outside CORSMiddleware. Without these headers the
    # browser reports a CORS error and hides the 500.
    origin = request.headers.get("origin")
    headers = {"Vary": "Origin", "X-Request-ID": getattr(request.state, "request_id", "")}
    if origin and ("*" in _cors_origins or origin in _cors_origins):
        headers["Access-Control-Allow-Origin"] = origin
        if settings.CORS_ALLOW_CREDENTIALS:
            headers["Access-Control-Allow-Credentials"] = "true"
    return JSONResponse(
        status_code=500,
        content={"code": 500, "message": "Internal Server Error", "data": None},
        headers=headers,
    )

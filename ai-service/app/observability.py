"""Small dependency-free observability hooks for local and hosted deployments."""
from __future__ import annotations

import logging
import time
from collections import Counter
from uuid import uuid4

from starlette.datastructures import MutableHeaders
from starlette.middleware.errors import ServerErrorMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send
from starlette.concurrency import run_in_threadpool
from sqlalchemy.exc import SQLAlchemyError

from .request_telemetry import RequestTelemetry, telemetry_store
from prometheus_client import Counter as PromCounter, Histogram

API_REQUESTS = PromCounter('finvision_http_requests_total', 'HTTP requests', ['method', 'route', 'status'])
API_DURATION = Histogram('finvision_http_request_duration_seconds', 'HTTP latency', ['method', 'route'])

logger = logging.getLogger("finvision.api")
_request_counts: Counter[str] = Counter()


class RequestMetricsMiddleware:
    """Send the response before performing best-effort persistent telemetry.

    Await the writer in the ASGI request task after sending the final body,
    rather than detaching a task that a serverless runtime may immediately kill.
    """
    def __init__(self, app: ASGIApp, store: RequestTelemetry | None = telemetry_store):
        # Match FastAPI's default 500 response and let it be sent before
        # recording unexpected handler exceptions; re-raise for normal logging.
        self.app = ServerErrorMiddleware(app)
        self.store = store

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = MutableHeaders(scope=scope).get("x-request-id", uuid4().hex)
        started = time.perf_counter()
        status = 500
        finished = None
        observed_at = None

        async def send_response(message: Message) -> None:
            nonlocal status, finished, observed_at
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message)["x-request-id"] = request_id
            await send(message)
            if message["type"] == "http.response.body" and not message.get("more_body", False):
                finished = time.perf_counter()
                observed_at = time.time()

        try:
            await self.app(scope, receive, send_response)
        finally:
            duration_ms = round(((finished if finished is not None else time.perf_counter()) - started) * 1000, 2)
            route = getattr(scope.get("route"), "path", None) or "unmatched"
            method = scope["method"]
            API_REQUESTS.labels(method, route, str(status)).inc()
            API_DURATION.labels(method, route).observe(duration_ms / 1000)
            _request_counts[route] += 1
            logger.info(
                "request_complete method=%s path=%s status=%s duration_ms=%s request_id=%s",
                method, route, status, duration_ms, request_id,
            )
            if self.store is not None:
                try:
                    await run_in_threadpool(
                        self.store.record, route, status, duration_ms, now=observed_at,
                    )
                except SQLAlchemyError:
                    logger.warning("request_telemetry_write_failed")


def request_metrics() -> dict[str, int]:
    return dict(_request_counts)

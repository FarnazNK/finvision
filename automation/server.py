"""A private API that n8n calls. Run it on your own machine or network, never on the public site.

    AUTOMATION_API_KEY=<32+ random characters> uvicorn --factory automation.server:create_app --port 8100
"""
from __future__ import annotations

import hashlib
import hmac
import os
from collections.abc import Callable

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from . import services
from .agent import Choose, investigate, report
from .cash_flow import RatesUnavailable, ReviewRequest
from .store import ReviewStore


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    approved: bool
    channel: str = Field(min_length=1, max_length=80, description="Where the decision was made, e.g. 'slack'")


class Delivery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    itemId: str = Field(min_length=1, max_length=80)


def create_app(load_rates: Callable | None = None, choose: Choose | None = None, store: ReviewStore | None = None) -> FastAPI:
    key = os.getenv("AUTOMATION_API_KEY", "")
    if len(key) < 32:
        raise RuntimeError("Set AUTOMATION_API_KEY to at least 32 random characters")
    owner = os.getenv("AUTOMATION_OWNER", "").strip()
    if not owner:
        raise RuntimeError("Set AUTOMATION_OWNER to the person who answers for this agent")
    load_rates = load_rates or services.load_rates
    choose = choose or services.configured_model()
    store = store or ReviewStore(os.getenv("AUTOMATION_DB", "automation.db"))

    def authorize(authorization: str = Header(default="")) -> None:
        if not hmac.compare_digest(authorization.encode(), f"Bearer {key}".encode()):
            raise HTTPException(401, "Invalid key")

    app = FastAPI(title="FinVision payables agent", docs_url=None, redoc_url=None, openapi_url=None)
    private = [Depends(authorize)]

    @app.exception_handler(RequestValidationError)
    def invalid(_, exc: RequestValidationError):
        # Say what is wrong without echoing invoice values into n8n's logs.
        return JSONResponse(status_code=422, content={"detail": [
            {"field": ".".join(map(str, e["loc"][1:])), "problem": e["msg"]} for e in exc.errors()]})

    @app.get("/health")
    def health() -> dict:
        return {"status": "ok"}

    @app.post("/reviews", dependencies=private)
    def create(request: ReviewRequest) -> dict:
        review = hashlib.sha256(request.model_dump_json().encode()).hexdigest()[:24]
        saved = store.get(review)
        if saved:
            return saved
        try:
            result = report(investigate(request, load_rates(request), choose))
        except RatesUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
        return store.add(review, "pending" if result["proposal"] else "no_action", {**result, "owner": owner})

    def move(review: str, start: str, end: str, detail: str) -> dict:
        changed = store.move(review, start, end, detail)
        saved = store.get(review)
        if not saved:
            raise HTTPException(404, "Unknown review")
        return {**saved, "changed": changed}

    @app.post("/reviews/{review}/decision", dependencies=private)
    def decide(review: str, decision: Decision) -> dict:
        return move(review, "pending", "approved" if decision.approved else "rejected", decision.channel)

    @app.post("/reviews/{review}/delivered", dependencies=private)
    def delivered(review: str, delivery: Delivery) -> dict:
        return move(review, "approved", "delivered", delivery.itemId)

    @app.get("/reviews/{review}/history", dependencies=private)
    def history(review: str) -> dict:
        if not store.get(review):
            raise HTTPException(404, "Unknown review")
        return {"events": store.history(review)}

    return app

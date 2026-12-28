"""Record reviewed invoices and settlements. No funds move through this API."""
import logging
import os
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Date, bindparam, text
from sqlalchemy.exc import SQLAlchemyError

from .persistence import SessionLocal, UserRecord

logger = logging.getLogger("finvision.ledger")
RequestKey = Annotated[UUID, Header(alias="Idempotency-Key")]
InvoiceId = Annotated[int, Path(gt=0, le=2**31 - 1)]


class Amount(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount_cents: int = Field(strict=True, gt=0, le=100_000_000_000)


class Invoice(Amount):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    reference: str = Field(min_length=1, max_length=100, pattern=r"^[^\x00-\x1f]+$")
    direction: Literal["bill", "receipt"]
    currency: Literal["CAD", "USD", "EUR", "GBP"]
    due: date


def require_ledger(response: Response):
    if os.getenv("FINVISION_ENABLE_LEDGER", "").lower() != "true":
        raise HTTPException(404, "Ledger disabled")
    response.headers["Cache-Control"] = "private, no-store"


def unavailable():
    # SQL errors may contain bound parameters. Never log the exception or body.
    logger.warning("ledger_database_unavailable")
    return HTTPException(503, "Ledger unavailable. Retry with the same idempotency key.")


def replay(row, expected):
    if not row or any(row[name] != value for name, value in expected.items()):
        raise HTTPException(409, "Idempotency key or invoice reference already used")
    return dict(row)


def save_invoice(user_id: int, key: UUID, invoice: Invoice):
    fields = invoice.model_dump()
    identity = {"user_id": user_id, "request_id": str(key)}
    with SessionLocal.begin() as session:
        # A replay returns the original receipt, even if the balance has changed since.
        session.execute(text("""
            INSERT INTO cash_invoices
                (user_id, request_id, reference, direction, currency, due, amount_cents)
            VALUES (:user_id, :request_id, :reference, :direction, :currency, :due, :amount_cents)
            ON CONFLICT DO NOTHING
        """).bindparams(bindparam("due", type_=Date)), {**identity, **fields})
        row = session.execute(text("""
            SELECT id, reference, direction, currency, due, amount_cents, created_at
            FROM cash_invoices WHERE user_id = :user_id AND request_id = :request_id
        """).columns(due=Date), identity).mappings().first()
        return replay(row, fields)


def record_payment(user_id: int, key: UUID, invoice_id: int, payment: Amount):
    identity = {"user_id": user_id, "request_id": str(key)}
    fields = {"invoice_id": invoice_id, "amount_cents": payment.amount_cents}
    params = {**identity, **fields}
    with SessionLocal() as session:
        # The conditional update serializes competing payments on this row.
        remaining = session.execute(text("""
            UPDATE cash_invoices SET paid_cents = paid_cents + :amount_cents
            WHERE user_id = :user_id AND id = :invoice_id
              AND amount_cents - paid_cents >= :amount_cents
            RETURNING amount_cents - paid_cents
        """), params).scalar_one_or_none()
        if remaining is not None:
            row = session.execute(text("""
                INSERT INTO cash_payments
                    (user_id, request_id, invoice_id, amount_cents, remaining_cents)
                VALUES (:user_id, :request_id, :invoice_id, :amount_cents, :remaining)
                ON CONFLICT (user_id, request_id) DO NOTHING
                RETURNING id, invoice_id, amount_cents, remaining_cents, created_at
            """), {**params, "remaining": remaining}).mappings().first()
            if row:
                session.commit()
                return dict(row)
            # A retry lost the unique-key race. Undo its provisional balance change.
            session.rollback()
        row = find_payment(session, identity)
        if row:
            return replay(row, fields)
        require_invoice(session, user_id, invoice_id)
        raise HTTPException(409, "Payment exceeds the outstanding amount")


def find_payment(session, identity):
    return session.execute(text("""
        SELECT id, invoice_id, amount_cents, remaining_cents, created_at
        FROM cash_payments WHERE user_id = :user_id AND request_id = :request_id
    """), identity).mappings().first()


def require_invoice(session, user_id, invoice_id):
    if not session.scalar(text("""
        SELECT id FROM cash_invoices WHERE user_id = :user_id AND id = :invoice_id
    """), {"user_id": user_id, "invoice_id": invoice_id}):
        raise HTTPException(404, "Invoice not found")


def build_ledger_router(current_user, require_accounts, enforce_rate_limit):
    router = APIRouter(prefix="/api/ledger", dependencies=[
        Depends(require_accounts), Depends(require_ledger), Depends(enforce_rate_limit),
    ])

    @router.get("/ready")
    def ready():
        try:
            with SessionLocal() as session:
                session.execute(text("SELECT id FROM cash_invoices LIMIT 0"))
                session.execute(text("SELECT id FROM cash_payments LIMIT 0"))
        except SQLAlchemyError:
            raise unavailable() from None
        return {"status": "ready"}

    @router.post("/invoices")
    def create(invoice: Invoice, key: RequestKey, user: UserRecord = Depends(current_user)):
        try:
            return save_invoice(user.id, key, invoice)
        except SQLAlchemyError:
            raise unavailable() from None

    @router.get("/invoices")
    def invoices(user: UserRecord = Depends(current_user), after: int = Query(0, ge=0, le=2**31 - 1)):
        try:
            with SessionLocal() as session:
                return [dict(row) for row in session.execute(text("""
                    SELECT id, reference, direction, currency, due, amount_cents, paid_cents,
                           amount_cents - paid_cents AS remaining_cents, created_at
                    FROM cash_invoices WHERE user_id = :user_id AND id > :after
                    ORDER BY id LIMIT 100
                """), {"user_id": user.id, "after": after}).mappings()]
        except SQLAlchemyError:
            raise unavailable() from None

    @router.post("/invoices/{invoice_id}/payments")
    def settle(invoice_id: InvoiceId, payment: Amount, key: RequestKey, user: UserRecord = Depends(current_user)):
        try:
            return record_payment(user.id, key, invoice_id, payment)
        except SQLAlchemyError:
            raise unavailable() from None

    @router.get("/invoices/{invoice_id}/payments")
    def history(invoice_id: InvoiceId, user: UserRecord = Depends(current_user),
                after: int = Query(0, ge=0, le=2**31 - 1)):
        try:
            with SessionLocal() as session:
                require_invoice(session, user.id, invoice_id)
                return [dict(row) for row in session.execute(text("""
                    SELECT id, invoice_id, amount_cents, remaining_cents, created_at
                    FROM cash_payments WHERE user_id = :user_id AND invoice_id = :invoice_id AND id > :after
                    ORDER BY id LIMIT 100
                """), {"user_id": user.id, "invoice_id": invoice_id, "after": after}).mappings()]
        except SQLAlchemyError:
            raise unavailable() from None

    return router

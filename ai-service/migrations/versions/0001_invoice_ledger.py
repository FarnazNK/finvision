"""Account-owned invoices and immutable payment history."""
import sqlalchemy as sa
from alembic import op

revision = "0001_invoice_ledger"
down_revision = None


def upgrade():
    op.create_table(
        "cash_invoices",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("request_id", sa.String(36), nullable=False),
        sa.Column("reference", sa.String(100), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("direction", sa.String(7), nullable=False),
        sa.Column("due", sa.Date, nullable=False),
        sa.Column("amount_cents", sa.BigInteger, nullable=False),
        sa.Column("paid_cents", sa.BigInteger, server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "request_id"),
        sa.UniqueConstraint("user_id", "reference"),
        sa.UniqueConstraint("user_id", "id"),
        sa.CheckConstraint("currency IN ('USD','CAD','EUR','GBP')"),
        sa.CheckConstraint("direction IN ('bill','receipt')"),
        sa.CheckConstraint("amount_cents BETWEEN 1 AND 100000000000"),
        sa.CheckConstraint("paid_cents BETWEEN 0 AND amount_cents"),
    )
    op.create_table(
        "cash_payments",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, nullable=False),
        sa.Column("invoice_id", sa.Integer, nullable=False),
        sa.Column("request_id", sa.String(36), nullable=False),
        sa.Column("amount_cents", sa.BigInteger, nullable=False),
        sa.Column("remaining_cents", sa.BigInteger, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id", "invoice_id"], ["cash_invoices.user_id", "cash_invoices.id"]),
        sa.UniqueConstraint("user_id", "request_id"),
        sa.CheckConstraint("amount_cents > 0 AND remaining_cents >= 0"),
    )
    op.create_index("ix_cash_payments_history", "cash_payments", ["user_id", "invoice_id", "id"])


def downgrade():
    # Roll back application code independently. Never silently delete payment history.
    for table in ("cash_payments", "cash_invoices"):
        if op.get_bind().execute(sa.text(f"SELECT 1 FROM {table} LIMIT 1")).first():
            raise RuntimeError("Cannot drop a populated invoice ledger")
    op.drop_table("cash_payments")
    op.drop_table("cash_invoices")

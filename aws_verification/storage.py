"""AWS SDK request contracts; no implicit clients or cloud credentials.

Only the fixed synthetic fixture can be persisted. The caller supplies explicit
S3 and DynamoDB clients; the supported demo uses botocore Stubber, not AWS.
"""
from __future__ import annotations

from botocore.exceptions import ClientError

from .handler import canonical_json, verify_fixture


class EvidenceStoreUnavailable(RuntimeError):
    pass


def persist_fixture(*, scenario: str, s3, dynamodb, bucket: str, table: str) -> dict:
    """Persist immutable content-addressed evidence and an idempotent index.

    S3 is written first. A retry after an interrupted index write targets the
    same object. No transaction across services is claimed.
    """
    if not bucket or not table or s3 is None or dynamodb is None:
        raise ValueError("Explicit clients and resource names are required")
    report = verify_fixture(scenario)
    report_id = report["report_id"]
    key = f"synthetic-verification/{report_id}.json"
    body = canonical_json(report)
    try:
        s3.put_object(Bucket=bucket, Key=key, Body=body, ContentType="application/json",
                      IfNoneMatch="*")
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") not in {"PreconditionFailed", "412"}:
            raise EvidenceStoreUnavailable("Evidence write failed") from None
    try:
        dynamodb.put_item(
            TableName=table,
            Item={"report_id": {"S": report_id}, "object_key": {"S": key},
                  "decision": {"S": report["decision"]}},
            ConditionExpression="attribute_not_exists(report_id)",
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") != "ConditionalCheckFailedException":
            raise EvidenceStoreUnavailable("Evidence index write failed") from None
        return {"report_id": report_id, "object_key": key, "already_indexed": True}
    return {"report_id": report_id, "object_key": key, "already_indexed": False}

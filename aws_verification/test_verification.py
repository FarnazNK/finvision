import json

import boto3
from botocore.stub import Stubber
import pytest

from aws_verification.handler import canonical_json, lambda_handler, verify_fixture
from aws_verification.storage import EvidenceStoreUnavailable, persist_fixture


@pytest.mark.parametrize("scenario,decision,review", [
    ("match", "consistent_fixture", False),
    ("conflict", "conflicting_evidence", True),
    ("missing", "insufficient_evidence", True),
])
def test_lambda_contract(scenario, decision, review, monkeypatch):
    monkeypatch.setattr(boto3, "client", lambda *a, **k: pytest.fail("Unexpected AWS client"))
    result = lambda_handler({"scenario": scenario})
    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["decision"] == decision
    assert body["human_review_required"] is review
    assert body["mode"] == "synthetic_offline"
    assert body == verify_fixture(scenario)


@pytest.mark.parametrize("event", [None, {}, {"scenario": []}, {"scenario": "unknown"},
                                    {"scenario": "match", "account": "not allowed"}])
def test_invalid_input(event):
    assert lambda_handler(event)["statusCode"] == 400


def contracts():
    # Explicit fake credentials prevent SDK credential discovery or metadata access.
    config = dict(region_name="us-east-1", aws_access_key_id="testing",
                  aws_secret_access_key="testing", aws_session_token="testing")
    s3, db = boto3.client("s3", **config), boto3.client("dynamodb", **config)
    report = verify_fixture("match")
    rid = report["report_id"]
    key = f"synthetic-verification/{rid}.json"
    object_params = dict(Bucket="synthetic-only", Key=key, Body=canonical_json(report),
                         ContentType="application/json", IfNoneMatch="*")
    index_params = dict(TableName="synthetic-only",
                        Item={"report_id": {"S": rid}, "object_key": {"S": key},
                              "decision": {"S": report["decision"]}},
                        ConditionExpression="attribute_not_exists(report_id)")
    return s3, db, object_params, index_params


def test_sdk_contract_and_idempotent_retry():
    s3, db, obj, index = contracts()
    with Stubber(s3) as s, Stubber(db) as d:
        s.add_response("put_object", {}, obj)
        d.add_response("put_item", {}, index)
        s.add_client_error("put_object", "PreconditionFailed", http_status_code=412,
                           expected_params=obj)
        d.add_client_error("put_item", "ConditionalCheckFailedException", http_status_code=400,
                           expected_params=index)
        args = dict(scenario="match", s3=s3, dynamodb=db, bucket="synthetic-only", table="synthetic-only")
        first = persist_fixture(**args)
        retry = persist_fixture(**args)
        assert first["already_indexed"] is False and retry["already_indexed"] is True
        assert first["report_id"] == retry["report_id"]
        s.assert_no_pending_responses()
        d.assert_no_pending_responses()


def test_storage_error_stops_before_index_write():
    s3, db, obj, _ = contracts()
    with Stubber(s3) as s, Stubber(db) as d:
        s.add_client_error("put_object", "AccessDenied", http_status_code=403, expected_params=obj)
        with pytest.raises(EvidenceStoreUnavailable, match="Evidence write failed"):
            persist_fixture(scenario="match", s3=s3, dynamodb=db,
                            bucket="synthetic-only", table="synthetic-only")
        s.assert_no_pending_responses()
        d.assert_no_pending_responses()

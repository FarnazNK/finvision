"""Run from repository root: python -m aws_verification conflict"""
import argparse
import json

from .handler import lambda_handler

parser = argparse.ArgumentParser(description="Offline synthetic verification (no AWS calls)")
parser.add_argument("scenario", choices=["match", "conflict", "missing"])
args = parser.parse_args()
response = lambda_handler({"scenario": args.scenario})
print(json.dumps(json.loads(response["body"]), indent=2))

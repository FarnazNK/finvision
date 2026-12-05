"""Render recorded model usage without exposing prompts or source."""
import json
from pathlib import Path

p = Path("factory-usage.json")
print("## FinVision factory execution")
if not p.exists():
    print("No completed model calls recorded.")
else:
    report = json.loads(p.read_text())
    print("| Agent | Input tokens | Output tokens | Seconds |")
    print("|---|---:|---:|---:|")
    for call in report["calls"]:
        role = call["role"].replace("|", " ")
        print(f"| {role} | {call['input_tokens']} | {call['output_tokens']} | {call['seconds']} |")
    print(f"\nTotal input/output tokens: {report['input_tokens']} / {report['output_tokens']}")
    cost = report.get("estimated_usd")
    print(f"\nModel API cost (USD): {cost}" if cost is not None else "\nCost not recorded.")
    print("\nUsage covers completed model responses only. Standard public-repository runner compute is free; storage limits still apply.")

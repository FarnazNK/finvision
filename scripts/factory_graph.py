"""Open-source LangGraph orchestration; no hosted tracing or inference service."""
import hashlib
import os
from typing import TypedDict
from factory_patch import apply_edits

# Disable optional LangSmith tracing before importing the SDK.
os.environ["LANGSMITH_TRACING"] = "false"
os.environ["LANGCHAIN_TRACING_V2"] = "false"
os.environ["LANGCHAIN_TRACING"] = "false"
from langgraph.graph import StateGraph, START, END


class FactoryState(TypedDict, total=False):
    context: dict
    plan: dict
    approved_plan: dict
    bundle: dict
    previous: dict
    failed_checks: list
    diagnostics: list
    security: dict
    qa: dict
    approved: bool
    repair_count: int


def run_graph(initial, model_call, validate):
    """Run bounded architect, developer, parallel reviews and conditional repair."""
    def architect(state):
        if "approved_plan" in state:
            return {"plan": state["approved_plan"]}
        plan = model_call("architect", {**state["context"],
                          "request": "Return {plan: string, acceptance: [string]}."}, 1800)
        if not isinstance(plan.get("plan"), str) or not isinstance(plan.get("acceptance"), list):
            raise ValueError("Invalid architect plan")
        return {"plan": plan}

    def bundle_for(state, candidate):
        sources = state["context"]["sources"]
        files = candidate["files"]
        for item in files:
            if item["path"] not in sources:
                raise ValueError("Unapproved path")
            source = sources[item["path"]]
            if "edits" not in item or "content" in item:
                raise ValueError("Only exact text edits are accepted")
            item["content"] = apply_edits(source, item.pop("edits"))
            item["before"] = hashlib.sha256(source.encode()).hexdigest()
        bundle = {"files": files}
        validate(bundle)
        return bundle

    def developer(state):
        payload = {**state["context"], "plan": state["plan"],
                   "request": "Return {files: [{path: string, edits: [{old: exact unique text, new: replacement text}]}]}. Only modify supplied files; express every edit against the original source in sequence."}
        role = "developer"
        if "previous" in state:
            role = "test failure repair developer"
            payload.update(candidate=state["previous"], failed_checks=state["failed_checks"], diagnostics=state.get("diagnostics", []))
            payload["request"] += " Correct failures. Do not disable tests or checks."
        return {"bundle": bundle_for(state, model_call(role, payload, 8000))}

    def review(state, role, key):
        request = "Return {approved: boolean, findings: [string]}. Reject unsafe or incorrect changes."
        if "approved_plan" in state:
            request += " Also return criteria: [{id: string, assessment: pass/fail/uncertain, rationale: string}] for every approved criterion. Do not claim tests ran."
        result = model_call(role, {**state["context"], "plan": state["plan"],
                            "candidate": state["bundle"], "request": request}, 1500)
        if type(result.get("approved")) is not bool or not isinstance(result.get("findings"), list):
            raise ValueError("Invalid review")
        if "approved_plan" in state:
            expected = {item["id"] for item in state["approved_plan"]["acceptance"]}
            criteria = result.get("criteria")
            if not isinstance(criteria, list) or any(not isinstance(c, dict) or c.get("assessment") not in {"pass", "fail", "uncertain"} or not isinstance(c.get("rationale"), str) or not c["rationale"].strip() for c in criteria):
                raise ValueError("Invalid criterion review")
            if len(criteria) != len(expected) or {c["id"] for c in criteria} != expected:
                raise ValueError("Incomplete criterion review")
            result["approved"] = result["approved"] and all(c["assessment"] == "pass" for c in criteria)
        return {key: result}

    def decision(state):
        return {"approved": all(state[key]["approved"] is True for key in ("security", "qa"))}

    def route(state):
        return "finish" if state["approved"] or state["repair_count"] >= 1 else "repair"

    def repair(state):
        candidate = model_call("repair developer", {**state["context"], "plan": state["plan"],
                               "candidate": state["bundle"],
                               "reviews": [state["security"], state["qa"]],
                               "request": "Return {files: [{path: string, edits: [{old: exact unique text, new: replacement text}]}]} addressing findings; express the complete intended change as edits against the original source."}, 8000)
        return {"bundle": bundle_for(state, candidate), "repair_count": state["repair_count"] + 1}

    graph = StateGraph(FactoryState)
    graph.add_node("architect", architect)
    graph.add_node("developer", developer)
    graph.add_node("security", lambda s: review(s, "privacy and security reviewer", "security"))
    graph.add_node("qa", lambda s: review(s, "financial correctness and QA reviewer", "qa"))
    graph.add_node("decision", decision)
    graph.add_node("repair", repair)
    graph.add_edge(START, "architect")
    graph.add_edge("architect", "developer")
    for node in ("security", "qa"):
        graph.add_edge("developer", node)
        graph.add_edge("repair", node)
    graph.add_edge(["security", "qa"], "decision")
    graph.add_conditional_edges("decision", route, {"finish": END, "repair": "repair"})
    return graph.compile().invoke(initial, config={"recursion_limit": 12, "max_concurrency": 2})

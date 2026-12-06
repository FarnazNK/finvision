"""Bounded, deterministic agentic retrieval. No model, network or paid API."""
from __future__ import annotations

import os
import re
from typing import TypedDict

os.environ["LANGSMITH_TRACING"] = "false"
os.environ["LANGCHAIN_TRACING_V2"] = "false"
os.environ["LANGCHAIN_TRACING"] = "false"
from langgraph.graph import END, START, StateGraph

from .rag import RetrievedChunk, Retriever, _terms

MAX_SEARCHES = 4
MIN_COVERAGE = 0.6
EXPANSIONS = {
    "risk": "risk uncertainty exposure volatility",
    "risks": "risk uncertainty exposure volatility",
    "returns": "returns performance gains losses",
    "performance": "performance returns gains losses",
    "diversification": "diversification allocation concentration",
    "concentration": "concentration allocation diversification",
    "profit": "profit earnings income margin",
    "revenue": "revenue sales turnover",
}


class SearchState(TypedDict, total=False):
    question: str
    symbol: str | None
    limit: int
    pending: list[str]
    queries: list[str]
    matches: list[RetrievedChunk]
    coverage: float


def query_plan(question: str) -> list[str]:
    parts = re.split(r"\s+(?:and|versus|vs\.?)\s+|[;?]", question, flags=re.I)
    expanded = " ".join(dict.fromkeys(
        EXPANSIONS[t] for t in _terms(question) if t in EXPANSIONS
    ))
    candidates = [question, *[p.strip() for p in parts if len(_terms(p)) >= 2]]
    if expanded:
        candidates.append(expanded)
    return list(dict.fromkeys(q for q in candidates if q.strip()))[:MAX_SEARCHES]


def evidence_coverage(question: str, matches: list[RetrievedChunk]) -> float:
    terms = set(_terms(question))
    if not terms:
        return 0.0
    evidence = set()
    for match in matches:
        evidence.update(_terms(match.chunk.title + " " + match.chunk.text))
    return len(terms & evidence) / len(terms)


def build_graph(retriever: Retriever):
    def plan(state):
        return {"pending": query_plan(state["question"]), "queries": [], "matches": []}

    def search(state):
        query, *remaining = state["pending"]
        hits = retriever.search(query, symbol=state.get("symbol"), limit=state["limit"])
        merged = {m.chunk.chunk_id: m for m in state["matches"]}
        for hit in hits:
            old = merged.get(hit.chunk.chunk_id)
            if old is None or hit.score > old.score:
                merged[hit.chunk.chunk_id] = hit
        # Re-rank against the original question rather than treating scores
        # from distinct rewritten queries as directly comparable.
        terms = set(_terms(state["question"]))
        def rank(match):
            chunk_terms = set(_terms(match.chunk.title + " " + match.chunk.text))
            return (-len(terms & chunk_terms), -match.score, match.chunk.chunk_id)
        matches = sorted(merged.values(), key=rank)[:state["limit"]]
        return {"matches": matches, "pending": remaining,
                "queries": [*state["queries"], query]}

    def evaluate(state):
        return {"coverage": evidence_coverage(state["question"], state["matches"])}

    def route(state):
        if not state["pending"] or len(state["queries"]) >= MAX_SEARCHES:
            return END
        # Compound questions search their subquestions even if the first hit
        # has good lexical coverage; otherwise retry only if evidence is weak.
        compound = bool(re.search(r"\s+(?:and|versus|vs\.?)\s+|;", state["question"], re.I))
        if state["coverage"] >= MIN_COVERAGE and not compound:
            return END
        return "search"

    graph = StateGraph(SearchState)
    graph.add_node("plan", plan)
    graph.add_node("search", search)
    graph.add_node("evaluate", evaluate)
    graph.add_edge(START, "plan")
    graph.add_edge("plan", "search")
    graph.add_edge("search", "evaluate")
    graph.add_conditional_edges("evaluate", route, {"search": "search", END: END})
    return graph.compile()


def agentic_search(retriever: Retriever, question: str, symbol=None, limit=5):
    if not 1 <= limit <= 10 or not question.strip():
        raise ValueError("Invalid research query")
    return build_graph(retriever).invoke(
        {"question": question, "symbol": symbol, "limit": limit},
        config={"recursion_limit": 12},
    )

from app.llm import generate_insight
from app.schemas import PortfolioSnapshot

def test_mixed_currency_insights_refuse_nominal_aggregation():
    snapshot = PortfolioSnapshot(baseCurrency="USD", holdings=[dict(
        id="1", symbol="RY", name="Royal Bank", assetClass="equity",
        quantity=10, costBasis=100, price=120, dayChangePct=0, currency="CAD",
    )])
    result = generate_insight("What is my portfolio value?", snapshot)
    assert result.guardrail == "refused:currency_mismatch"
    assert not result.citations

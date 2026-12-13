# Financial assistant reliability

The existing authenticated/demo insight routes support a bounded, deterministic
public-market research path. Examples: "What is USD/CAD?", "Show Canadian yield
curve", "FX basket risk". Supported FX pairs are USD/CAD, EUR/CAD and GBP/CAD.
The yield curve and FX basket reuse the published dataset and quantitative
engines with a fixed 90-calendar-day window; the latest rate uses 30 days.
No LLM, paid key, portfolio values or customer figures are used in this path.
Source citations and field-level figures are built by code. Stale data,
archive fallback and insufficient observations produce explicit unavailable
responses rather than invented results. The existing screening and access
checks still apply. Historical portfolio questions that require dated
prices return a data requirement, not estimates derived from a snapshot.

The optional model path now requires at least one successful analytics tool
before accepting an answer; tool names must be on the request's allowlist,
arguments must be empty, and IDs unique within the response. Truncated and
malformed model responses fall back to deterministic analytics. Raw rejected
figures are no longer logged. Existing masking, numerical checks, refusal
rules and MCP parity remain in place. The historical model's numeric check
does not prove semantic correctness; market research avoids that issue for
these fixed fields by rendering directly from deterministic values.

Tests use synthetic fixtures and scripted models, not live customer data or
paid services. The new market path is a narrow research capability, not an
arbitrary financial Q&A agent or live equity quote service. No new dependencies.

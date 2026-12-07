"""Apply exact, bounded text edits; no shell commands or fuzzy patching."""


def apply_edits(source, edits):
    if not isinstance(edits, list) or not 1 <= len(edits) <= 20:
        raise ValueError("Expected 1–20 edits")
    for edit in edits:
        old, new = edit["old"], edit["new"]
        if not isinstance(old, str) or not isinstance(new, str) or not old or old == new:
            raise ValueError("Invalid edit")
        if source.count(old) != 1:
            raise ValueError("Edit must match exactly once")
        source = source.replace(old, new, 1)
    if len(source.encode()) > 24000:
        raise ValueError("Result exceeds size limit")
    return source

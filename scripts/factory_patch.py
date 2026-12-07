"""Apply bounded exact text edits; no shell commands or fuzzy patching."""


def apply_edits(source, edits):
    if not isinstance(edits, list) or not 1 <= len(edits) <= 20:
        raise ValueError("Expected 1–20 edits")
    changed_bytes = 0
    for edit in edits:
        old, new = edit["old"], edit["new"]
        if not isinstance(old, str) or not isinstance(new, str) or not old or old == new:
            raise ValueError("Invalid edit")
        if max(len(old.encode()), len(new.encode())) > 4000:
            raise ValueError("Each edit is limited to 4000 bytes")
        changed_bytes += len(old.encode()) + len(new.encode())
        if changed_bytes > 12000:
            raise ValueError("Total edit budget exceeded")
        if source.count(old) != 1:
            raise ValueError("Edit must match exactly once")
        source = source.replace(old, new, 1)
    if len(source.encode()) > 24000:
        raise ValueError("Result exceeds size limit")
    return source

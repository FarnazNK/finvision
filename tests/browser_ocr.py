"""Reads a made-up photo and a sideways scan with the real model, downloaded from its official source.

Separate from browser_ui.py, which never uses the network.
"""
import os

from playwright.sync_api import expect, sync_playwright

base = os.environ.get("UI_BASE_URL", "http://127.0.0.1:4173")
CASES = [("02-phone-photo.jpg", "PB-1042", "2520.00", "CAD", "2026-03-12"), ("11-sideways-unclear.pdf", "CL-7815", "582.75", "", "")]

with sync_playwright() as playwright:
    page = playwright.chromium.launch().new_page()
    posts = []
    page.on("request", lambda request: posts.append(request.url) if request.method != "GET" else None)
    page.goto(base + "/")
    for name, reference, amount, currency, due in CASES:
        page.locator('input[type="file"]').set_input_files(f"tests/fixtures/{name}")
        review = page.get_by_role("dialog", name="Check what was read")
        expect(review).to_be_visible(timeout=240_000)
        for label, value in (("Name or reference", reference), ("Amount", amount), ("Currency", currency), ("Due date", due)):
            expect(review.get_by_label(label)).to_have_value(value)
        review.get_by_role("button", name="Skip").click()
    assert not posts, f"Something was uploaded: {posts}"
print("Photo and scan read on the device")

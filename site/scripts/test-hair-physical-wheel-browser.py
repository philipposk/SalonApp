"""Local-only fixture. Point the preview's Supabase URL at http://127.0.0.1:3976."""
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


origin = sys.argv[1]
assert urlparse(origin).hostname in ("127.0.0.1", "localhost")
photos = ["/salon/work-DfxXqR_x5U5.jpg", "/salon/work-DfKpCqwke8J.jpg"]
data = {"home_galleries": {"hair": {"added": photos, "hidden": [
    "/salon/more/work-DIMYp25szuk-1.jpg", "/salon/work-Dc_qY-rjLRN.jpg",
]}}}


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        body = json.dumps([{"data": data}] if urlparse(self.path).path.endswith("/site_settings") else []).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


backend = ThreadingHTTPServer(("127.0.0.1", 3976), Fixture)
threading.Thread(target=backend.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    context = browser.new_context()
    context.add_cookies([{"name": "lang", "value": "en", "url": origin}])
    context.route("**/*", lambda route: route.continue_() if urlparse(route.request.url).netloc == urlparse(origin).netloc else route.abort())
    page = context.new_page()
    for width in [320, 390, 1280]:
        page.set_viewport_size({"width": width, "height": 850})
        page.goto(origin+"/?fx=force", wait_until="networkidle", timeout=60000)
        hair, nails = page.locator("#hair-gallery"), page.locator("#gallery")
        for region in [hair, nails]:
            expect(region.locator(".fx-ring")).to_be_visible(timeout=12000)
            expect(region.locator(".fx-ring-stage")).to_have_count(1)
            expect(region.locator('[data-gallery-layout="compact-wheel"]')).to_have_count(0)
        hair.locator(".fx-ring").scroll_into_view_if_needed()
        expect(hair.get_by_role("button", name="Hair portfolio, 1/2", exact=True)).to_be_visible(timeout=10000)
        assert page.evaluate("document.documentElement.scrollWidth") == width
        assert hair.locator(".fx-ring-card").count() == 8
        assert hair.locator(".fx-ring-card:visible").count() <= 2
        hair.get_by_role("button", name="Next photo").click()
        page.wait_for_timeout(800)
        assert hair.locator(".fx-ring-card:visible").count() <= 2
        # A visible card is navigable by the original lightbox integration.
        center = hair.get_by_role("button", name="Hair portfolio, 2/2", exact=True)
        expect(center).to_be_visible()
        center.click()
        expect(page.get_by_role("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).to_have_count(0)
        print(f"{width}px: old engine and arched stage on Hair and Nails, no visible duplicates, nav/lightbox works")
    page.goto(origin+"/?fx=off")
    expect(page.locator("#hair-gallery [data-gallery-layout='compact-wheel']")).to_be_visible()
    browser.close()
backend.shutdown()

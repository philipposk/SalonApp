"""Local browser regression: run next dev with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3976 and any dummy local anon key."""
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


origin = sys.argv[1]
assert urlparse(origin).hostname in ("127.0.0.1", "localhost")
data = {}
salon = Path(__file__).resolve().parents[1] / "public" / "salon"
hide_archive = ["/salon/" + p.relative_to(salon).as_posix() for p in salon.rglob("*")
                if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp", ".avif")]
seed = "/salon/more/work-DIMYp25szuk-1.jpg"
fixtures = [
    "/salon/work-DfxXqR_x5U5.jpg", "/salon/work-DfKpCqwke8J.jpg", "/salon/work-Demk7neo9ni.jpg",
    "/salon/work-Df2nHK4kS6w.jpg", "/salon/work-Dd6dQItMaSv.jpg", "/salon/work-DdtlASMjDm0.jpg",
    "/salon/work-Dcy_rtbRleK.jpg",
]


class FixtureBackend(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        body = json.dumps([{"data": data}] if urlparse(self.path).path.endswith("/site_settings") else []).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


fixture = ThreadingHTTPServer(("127.0.0.1", 3976), FixtureBackend)
threading.Thread(target=fixture.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    context = browser.new_context(reduced_motion="reduce")
    context.route("**/*", lambda route: route.continue_() if urlparse(route.request.url).netloc == urlparse(origin).netloc else route.abort())
    context.add_cookies([{"name": "lang", "value": "en", "url": origin}])
    page = context.new_page()
    hair = page.locator("#hair-gallery")
    compact = hair.locator('[data-gallery-layout="compact-wheel"]')

    def open_page(width=390, fx="off"):
        page.set_viewport_size({"width": width, "height": 850})
        page.goto(origin + "/?fx=" + fx, wait_until="networkidle", timeout=60000)
        assert page.evaluate("document.documentElement.scrollWidth") == width

    def show(count=1, **options):
        data.update(home_galleries={"hair": {"hidden": hide_archive, "added": [seed, *fixtures[:count - 1]], **options}})

    for width in [320, 390, 1280]:
        show()
        open_page(width)
        expect(compact.locator(".fx-ring-card")).to_have_count(1)
        assert compact.locator(".fx-ring-card").evaluate("(el) => getComputedStyle(el).borderTopLeftRadius") == "999px"
        card = compact.locator(".fx-ring-card").bounding_box()
        gallery = compact.bounding_box()
        assert abs(card["x"] + card["width"] / 2 - (gallery["x"] + gallery["width"] / 2)) <= 2
        assert 0.73 <= card["width"] / card["height"] <= 0.77
        expect(compact.get_by_role("button", name="Next photo")).to_have_count(0)
        assert hair.bounding_box()["y"] < page.locator("#gallery").bounding_box()["y"]
        compact.locator(".fx-ring-card").click()
        expect(page.get_by_role("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).to_have_count(0)
        print(f"{width}px: one centered arched photo above nails, no arrows; lightbox works")

    show(2)
    open_page(390)
    expect(compact.locator(".fx-ring-card")).to_have_count(2)
    expect(compact.get_by_role("button", name="Previous photo")).to_be_disabled()
    compact.get_by_role("button", name="Next photo").click()
    expect(compact.get_by_role("button", name="Next photo")).to_be_disabled()
    expect(compact.locator('[aria-live="polite"]')).to_have_text("2/2")

    show(4)
    open_page(390)
    expect(compact.locator(".fx-ring-card")).to_have_count(3)
    start = compact.get_by_role("button", name="Hair portfolio, 1/4")
    start.focus()
    page.keyboard.press("ArrowRight")
    expect(compact.get_by_role("button", name="Hair portfolio, 2/4")).to_be_focused()
    compact.locator(".fx-ring").evaluate("""el => {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles:true, isPrimary:true, pointerId:7, pointerType:'touch', button:0, clientX:220, clientY:215 }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles:true, isPrimary:true, pointerId:7, pointerType:'touch', button:0, clientX:100, clientY:218 }));
    }""")
    expect(compact.locator('[aria-live="polite"]')).to_have_text("3/4")
    expect(compact.locator(".fx-ring-card img")).to_have_count(3)
    print("Two photos: finite navigation. Four photos: real neighbours, keyboard focus and horizontal swipe.")

    for explicit in ["grid", "filmstrip"]:
        show(2, layout=explicit)
        open_page(1280)
        expect(hair.locator(f'[data-gallery-layout="{explicit}"]')).to_be_visible()
    show(2)
    data["home_galleries"]["nails"] = {"layout": "grid"}
    open_page(1280)
    expect(hair.locator('[data-gallery-layout="grid"]')).to_be_visible()
    show(1, visible=False)
    open_page(1280)
    expect(hair).to_have_count(0)
    expect(page.locator("#gallery")).to_be_visible()

    show(8)
    open_page(1280, "force")
    expect(hair.locator(".fx-ring")).to_be_visible()
    expect(compact).to_have_count(0)
    print("Explicit Grid/Filmstrip/Hide, Hair inheritance, and legacy 8+ wheel pass.")
    browser.close()
fixture.shutdown()

"""Local browser smoke. Run from site's isolated test checkout.

Generate short synthetic patterns (do not commit these files):
  mkdir -p public/salon/local-viewer-fixtures
  ffmpeg -hide_banner -loglevel error -y -f lavfi -i testsrc2=size=128x192:rate=12 \
    -t 7 -an -c:v libvpx public/salon/local-viewer-fixtures/test.webm
  for g in hair nails; do for n in {0..4}; do
    cp public/salon/local-viewer-fixtures/{test,$g-$n}.webm
  done; done

Start Next, with fake credentials pointing at this script's loopback backend:
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3975 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture-key +    npm run dev -- --hostname 127.0.0.1 --port 3984
Then:
  python scripts/test-mixed-wheel-browser.py http://127.0.0.1:3984
Set CHROMIUM_PATH only if not using Playwright's installed/default browser.
"""
import json
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


origin = sys.argv[1]
assert urlparse(origin).hostname in ("127.0.0.1", "localhost")
hair_src = "/salon/local-viewer-fixtures/hair-0.webm"
nail_src = "/salon/local-viewer-fixtures/nails-0.webm"
person = {"id": "test-stylist", "slug": "test-stylist", "name": "Test stylist", "title": "Technician",
          "bio": "", "specialties": [], "service_ids": [], "photo_url": None, "gallery": [],
          "hours": [None] * 7, "sort": 1}
data = {"gallery_media": {"revision": 0, "items": [
    {"id": f"00000000-0000-4000-8000-{g * 5 + i + 1:012}", "kind": "video",
     "src": f"/salon/local-viewer-fixtures/{group}-{i}.webm",
     "poster": "/salon/more/work-DIMYp25szuk-1.jpg",
     "title": f"Fixture {group} {i}", "serviceGroup": group,
     "technicianId": person["id"] if group == "hair" else None,
     "showHome": True, "showAbout": True}
    for g, group in enumerate(["hair", "nails"]) for i in range(5)
]}}


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlparse(self.path).path
        rows = [{"data": data}] if path.endswith("/site_settings") else [person] if path.endswith("/site_staff_public") else []
        body = json.dumps(rows).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


backend = ThreadingHTTPServer(("127.0.0.1", 3975), Fixture)
threading.Thread(target=backend.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    context = browser.new_context(viewport={"width": 390, "height": 850})
    context.add_cookies([{"name": "lang", "value": "en", "url": origin}])
    requested_videos = []

    def local_only(route):
        url = urlparse(route.request.url)
        if url.netloc != urlparse(origin).netloc:
            route.abort()
            return
        if url.path.endswith(".webm"):
            requested_videos.append(url.path)
        route.continue_()

    context.route("**/*", local_only)
    page = context.new_page()
    def visit(path):
        page.goto(origin+path, wait_until="networkidle", timeout=60000)
        assert page.evaluate("document.documentElement.scrollWidth") == page.viewport_size["width"]

    visit("/?fx=off")
    hair, nails = page.locator("#hair-gallery"), page.locator("#gallery")
    player = hair.locator("video").first
    expect(player).to_have_attribute("src", hair_src)
    assert player.evaluate("(v) => v.controls && v.paused && !v.autoplay && v.playsInline && v.preload === 'none'")
    assert not requested_videos
    player.evaluate("(v) => { v.muted = true; void v.play(); }")
    page.wait_for_function("document.querySelector('#hair-gallery video').currentTime > .1", timeout=12000)
    expect(page.get_by_role("dialog")).to_have_count(0)
    assert hair_src in requested_videos and nail_src not in requested_videos

    for path in ["/about?fx=off", "/team/test-stylist?fx=off"]:
        visit(path)
        page.get_by_role("button", name=re.compile("Fixture hair 0, video")).first.click()
        expect(page.get_by_role("dialog").locator("video")).to_have_attribute("src", hair_src)
        expect(page.get_by_role("link", name=re.compile("Test stylist")).last).to_be_visible()
        page.get_by_role("button", name="Close video").click()
    for width in [390, 1280]:
        page.set_viewport_size({"width":width, "height":850})
        visit("/?fx=force")
        stage = hair.locator(".fx-ring")
        stage.evaluate("(el) => el.scrollIntoView({block:'center', behavior:'instant'})")
        expect(stage.locator("video")).to_have_count(2, timeout=10000)
        hair.get_by_role("button", name="Next photo").click()
        expect(stage.locator("video")).to_have_count(3, timeout=10000)
        page.wait_for_function("""() => [...document.querySelectorAll('#hair-gallery video')].filter(v => v.muted && v.playsInline && !v.paused && v.currentTime > .05).length === 3""")
        stage.get_by_role("button", name=re.compile("Fixture hair 1, video")).click()
        expect(page.get_by_role("dialog")).to_have_count(0)
        expect(stage.get_by_role("button", name=re.compile("Fixture hair 1, video"))).not_to_have_attribute("aria-haspopup", "dialog")

        nails.locator(".fx-ring").evaluate("(el) => el.scrollIntoView({block:'center', behavior:'instant'})")
        nails.get_by_role("button", name="Next photo").click(click_count=2)
        expect(nails.locator("video")).to_have_count(5, timeout=10000)
        page.wait_for_function("""() => [...document.querySelectorAll('#gallery video')].filter(v => v.muted && !v.paused && v.currentTime > .05).length === 5""")
        nails.get_by_role("button", name=re.compile("Fixture nails 2, video")).click()
        expect(page.get_by_role("dialog")).to_have_count(0)
        page.evaluate("window.scrollTo({top:0, behavior:'instant'})")
        expect(nails.locator("video")).to_have_count(0)
        print(f"{width}px: 3 hair / 5 nails muted players, no homepage video dialog, offscreen clips released.")
    browser.close()
backend.shutdown()

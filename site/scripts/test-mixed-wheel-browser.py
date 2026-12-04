"""Local browser smoke. Run from site's isolated test checkout.

Generate short synthetic patterns (do not commit these files):
  mkdir -p public/salon/local-viewer-fixtures
  ffmpeg -hide_banner -loglevel error -y -f lavfi -i testsrc2=size=128x192:rate=12 \
    -t 7 -an -c:v libvpx public/salon/local-viewer-fixtures/test.webm
  for g in hair nails; do for n in {0..4}; do
    cp public/salon/local-viewer-fixtures/{test,$g-$n}.webm
  done; done

Start Next, with fake credentials pointing at this script's loopback backend:
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3975 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture-key \
    npm run dev -- --hostname 127.0.0.1 --port 3984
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
home_hair_src = "/salon/local-viewer-fixtures/hair-1.webm"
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
    browser_type = getattr(pw, os.environ.get("BROWSER_ENGINE", "chromium"))
    browser = browser_type.launch(**({"executable_path": os.environ.get("CHROMIUM_PATH"), "args": ["--no-sandbox"]} if browser_type.name == "chromium" else {}))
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
    expect(hair.locator("video")).to_have_count(1)
    expect(player).to_have_attribute("src", home_hair_src)
    assert player.evaluate("(v) => !v.controls && !v.autoplay && v.defaultMuted && v.muted && v.playsInline")
    page.wait_for_function("document.querySelector('#hair-gallery video').currentTime > .1", timeout=12000)
    expect(page.get_by_role("dialog")).to_have_count(0)
    assert home_hair_src in requested_videos

    # Fresh touch browser, with no user gestures, should not show a toolbar.
    phone = browser.new_context(viewport={"width": 402, "height": 744}, is_mobile=True, has_touch=True, device_scale_factor=3)
    phone.route("**/*", local_only)
    mobile = phone.new_page()
    mobile.goto(origin, wait_until="domcontentloaded")
    # WebKit can defer edge clips whose 3D projection is clipped. Check
    # that the center of each row runs there; Chromium exercises all slots.
    mobile.wait_for_function("""minimums => ['#hair-gallery', '#gallery'].every((id, i) =>
      [...document.querySelectorAll(id + ' video')].filter(v =>
        v.currentTime > .08 && v.defaultMuted && v.muted && v.playsInline && !v.controls &&
        v.dataset.homeVideoReady === 'true').length >= minimums[i])""",
        arg=[1, 1] if browser_type.name == "webkit" else [3, 5])
    assert mobile.locator(".home-gallery-controls").evaluate_all("els => els.length === 2 && els.every(el => el.getBoundingClientRect().height <= 1)")
    phone.close()

    # Reproduce an iPhone media-policy rejection without relying on iOS
    # settings. The covers stay visible (no native video chrome), and any
    # normal click can retry the previews if the browser now grants playback.
    policy_context = browser.new_context(viewport={"width": 402, "height": 744}, is_mobile=True, has_touch=True)
    policy_context.route("**/*", local_only)
    policy_page = policy_context.new_page()
    policy_page.add_init_script("""(() => {
        let allowed = false;
        window.addEventListener('click', () => { allowed = true; }, true);
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function() {
            if (!allowed) return Promise.reject(new DOMException('Gesture required', 'NotAllowedError'));
            return play.call(this);
        };
    })()""")
    policy_page.goto(origin, wait_until="domcontentloaded")
    policy_page.wait_for_function("""() => [...document.querySelectorAll('video[data-home-video-ready]')].length === 8""")
    assert policy_page.locator('video[data-home-video-ready]').evaluate_all("""vs => vs.every(v =>
       !v.autoplay && !v.controls && v.muted && v.dataset.homeVideoReady === 'false' &&
       getComputedStyle(v).opacity === '0' && v.parentElement.querySelector('img'))""")
    # Tap a card rather than a native play control.
    policy_page.locator("#hair-gallery .fx-ring-stage").evaluate("""el => {
        const card = Array.from(el.querySelectorAll('button')).find(b => b.querySelector('video'));
        card?.setAttribute('data-play-policy-tap','yes');
    }""")
    policy_page.locator("#hair-gallery button[data-play-policy-tap]").tap(force=True)
    policy_page.wait_for_function("""() => ['#hair-gallery','#gallery'].every(id =>
       [...document.querySelectorAll(id + ' video')].some(v=>v.dataset.homeVideoReady === 'true' &&
             getComputedStyle(v).opacity === '1' && v.currentTime > 0 && v.muted))""")
    policy_context.close()

    data["home_presentation"] = {"hairRotation": "off", "nailsRotation": "fast"}
    visit("/")
    h_stage = hair.locator(".fx-ring-stage")
    n_stage = nails.locator(".fx-ring-stage")
    initial_h = h_stage.get_attribute("style")
    initial_n = n_stage.get_attribute("style")
    page.wait_for_function("""initial => document.querySelector('#gallery .fx-ring-stage').getAttribute('style') !== initial""", arg=initial_n, timeout=10000)
    assert h_stage.get_attribute("style") == initial_h
    assert hair.locator("video").first.evaluate("v => !v.paused && v.currentTime > 0")
    del data["home_presentation"]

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
        hair_videos = [f"/salon/local-viewer-fixtures/hair-{i}.webm" for i in range(3)]
        expect(stage.locator("video")).to_have_count(3, timeout=10000)
        assert sorted(stage.locator("video").evaluate_all("vs => vs.map(v => v.getAttribute('src'))")) == hair_videos
        page.wait_for_function("""() => [...document.querySelectorAll('#hair-gallery video')].filter(v => v.muted && v.playsInline && !v.paused && v.currentTime > .05).length === 3""")
        if width == 1280:
            measured = stage.evaluate("""el => {
                const wrapper = el.closest('section');
                const initial = parseFloat(el.style.getPropertyValue('--card'));
                wrapper.style.setProperty('--home-gallery-scale', '0.72');
                window.dispatchEvent(new Event('resize'));
                const small = parseFloat(el.style.getPropertyValue('--card'));
                wrapper.style.setProperty('--home-gallery-scale', '9');
                window.dispatchEvent(new Event('resize'));
                const clamped = parseFloat(el.style.getPropertyValue('--card'));
                wrapper.style.removeProperty('--home-gallery-scale');
                window.dispatchEvent(new Event('resize'));
                return {initial, small, clamped};
            }""")
            assert measured['small'] < measured['clamped'] <= measured['small'] * 1.68, measured
            angle = "() => +(document.querySelector('#hair-gallery .fx-ring-stage').style.transform.match(/rotateY\\((-?[\\d.]+)deg\\)/)?.[1])"
            # Hover prevents the first turn. Leaving gives a full dwell, then
            # one smooth step. Opting out holds the next step, not the arrows.
            stage.hover()
            assert stage.evaluate("el => el.matches(':hover')")
            initial = page.evaluate(angle)
            assert initial is not None, stage.locator(".fx-ring-stage").get_attribute("style")
            page.wait_for_timeout(5200)
            assert page.evaluate(angle) == initial, (initial, page.evaluate(angle))
            page.mouse.move(2, 2)
            page.wait_for_function(f"() => ({angle})() < {initial - 1}", timeout=12000)
            step = 360 / stage.locator(".fx-ring-card").count()
            page.wait_for_function(f"""() => {{
                const current = ({angle})();
                return current < {initial - 1} && Math.abs(current / {step} - Math.round(current / {step})) < .001;
            }}""", timeout=25000)
            hair.get_by_role("button", name="Pause rotation").focus()
            hair.get_by_role("button", name="Pause rotation").press("Enter")
            expect(hair.get_by_role("button", name="Resume rotation")).to_be_visible()
            progressed = page.evaluate(angle)
            page.wait_for_timeout(5200)
            assert page.evaluate(angle) == progressed, (progressed, page.evaluate(angle))
            hair.get_by_role("button", name="Previous photo").click()
            previous = progressed + step
            page.wait_for_function(f"() => Math.abs(({angle})() - ({previous})) < .05")
            page.keyboard.press("Tab")
            expect(hair.get_by_role("button", name="Resume rotation")).to_be_focused()
        stage.get_by_role("button", name=re.compile("Fixture hair 1, video")).click()
        expect(page.get_by_role("dialog")).to_have_count(0)
        expect(stage.get_by_role("button", name=re.compile("Fixture hair 1, video"))).not_to_have_attribute("aria-haspopup", "dialog")

        # Nails can be visible and turn while Hair's timed checks run. A fresh
        # visit checks Nails' opening frame rather than its later position.
        if width == 1280:
            visit("/?fx=force")
        nails.locator(".fx-ring").evaluate("(el) => el.scrollIntoView({block:'center', behavior:'instant'})")
        expect(nails.locator("video")).to_have_count(5, timeout=10000)
        assert sorted(nails.locator("video").evaluate_all("vs => vs.map(v => v.getAttribute('src'))")) == [f"/salon/local-viewer-fixtures/nails-{i}.webm" for i in range(5)]
        page.wait_for_function("""() => [...document.querySelectorAll('#gallery video')].filter(v => v.muted && !v.paused && v.currentTime > .05).length === 5""")
        nails.get_by_role("button", name=re.compile("Fixture nails 2, video")).click()
        expect(page.get_by_role("dialog")).to_have_count(0)
        # Both wheels can now fit in the first viewport. Insert a test-only
        # spacer so this assertion really takes both galleries offscreen.
        page.evaluate("""() => {
            const spacer = document.createElement('div');
            spacer.style.height = '200vh';
            document.body.append(spacer);
            window.scrollTo({top:document.documentElement.scrollHeight, behavior:'instant'});
        }""")
        expect(nails.locator("video")).to_have_count(0)
        print(f"{width}px: 3 hair / 5 nails muted players, no homepage video dialog, offscreen clips released.")
    page.emulate_media(reduced_motion="reduce")
    visit("/")
    expect(page.locator(".fx-ring-stage[style*='rotateY']")).to_have_count(0)
    expect(hair.locator('[data-gallery-layout="compact-wheel"]')).to_have_count(1)
    expect(nails.locator('[data-gallery-layout="compact-wheel"]')).to_have_count(1)
    expect(hair.locator("video")).to_have_count(1)
    expect(nails.locator("video")).to_have_count(1)
    assert hair.locator("video").evaluate("v => v.controls && v.paused && !v.autoplay")
    expect(page.get_by_role("button", name="Pause rotation")).to_have_count(0)
    print("Autoplay/hover/pause/arrows, inherited size and clamping, and reduced-motion height/manual native playback verified.")
    browser.close()
backend.shutdown()

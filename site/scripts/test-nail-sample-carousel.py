"""Local small-preview/large-viewer regression. Does not upload photos."""
import os
import sys
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

origin = sys.argv[1]
assert urlparse(origin).hostname in ("localhost", "127.0.0.1")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    for width in (393, 1280):
        ctx = browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="no-preference")
        ctx.add_cookies([{"name":"lang","value":"en","url":origin}])
        ctx.route("**/*", lambda route: route.continue_() if urlparse(route.request.url).netloc == urlparse(origin).netloc else route.abort())
        p = ctx.new_page()
        p.goto(origin + "/try-on?for=nails", wait_until="domcontentloaded", timeout=120000)
        p.wait_for_load_state("networkidle")
        p.get_by_role("tab", name="Nails").click()
        example = p.locator("details[data-studio-example]")
        expect(example.locator('summary')).to_be_visible()
        p.add_style_tag(content='.emily-example-film{animation-play-state:paused!important}')
        example.locator('[data-nail-thumb="2"]').first.click()
        d = p.locator('dialog[open]')
        expect(d).to_be_visible()
        scroller = d.locator("[data-photo-rail]")
        expect(scroller).to_be_visible()
        expect(d.locator("[data-photo-index]").first).to_have_attribute("data-photo-index", "2")
        expect(d.locator("[data-photo-index]").last).to_have_attribute("data-photo-index", "2")
        assert scroller.evaluate("el => Math.round(el.scrollLeft/el.clientWidth) === 30")
        p.keyboard.press("ArrowRight")
        p.wait_for_function(
            "el => Math.round(el.scrollLeft/el.clientWidth) === 31", arg=scroller.element_handle())
        p.keyboard.press("Escape")
        expect(d).to_have_count(0)
        expect(example).to_have_attribute("open", "")
        example.locator('[data-sample-cell="0"]').click()
        expect(d).to_be_visible()
        p.wait_for_function("el => Math.round(el.scrollLeft/el.clientWidth) === 30", arg=d.locator("[data-photo-rail]").element_handle())
        d.get_by_role("button", name="Close", exact=False).first.click()
        expect(d).to_have_count(0)
        for key,slot in [("End",60),("Home",0)]:
            if example.get_attribute("open") is None:example.locator("summary").press("Space")
            example.locator('[data-sample-cell="0"]').click()
            p.keyboard.press(key)
            expect(d.locator(f'[data-viewer-slide="{slot}"][data-photo-index="0"]')).to_have_attribute("aria-hidden","false")
            expect(d).to_have_count(0);assert example.get_attribute("open") is None
            b=p.locator("[data-studio-add-photo]:visible")
            b.evaluate("el=>new Promise((resolve,reject)=>{let n=0;function check(){if(el.getAnimations().some(a=>a.id==='studio-photo-invite'&&a.effect.getTiming().iterations===5))resolve(true);else if(++n>60)reject('no five-pulse invitation');else requestAnimationFrame(check)}check()})")
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"Nail carousel passed {width}px")
        ctx.close()
    browser.close()

"""Grid Studio end-to-end UI test. Local server, synthetic JPEGs and stubbed AI, zero paid calls."""
from io import BytesIO
import base64, os, sys
from urllib.parse import urlparse
from PIL import Image,ImageDraw
from playwright.sync_api import expect, sync_playwright
origin=sys.argv[1]
assert urlparse(origin).hostname in ("localhost","127.0.0.1")
def image(w,h):
    img=Image.new("RGB",(w,h),"#a87d73")
    ImageDraw.Draw(img).rectangle([w//4,h//4,w//2,h//2],fill="#8d8a82")
    b=BytesIO();img.save(b,"JPEG");return b.getvalue()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    for lang,width,sizes in [("el",393,["3x4"]),("en",1280,["2x3","3x3","3x4"])]:
        ctx=browser.new_context(viewport={"width":width,"height":850});ctx.add_cookies([{"name":"lang","value":lang,"url":origin}]);calls=[]
        def intercept(route):
            req=route.request;u=urlparse(req.url)
            if u.scheme in ("blob","data"):return route.continue_()
            if u.netloc!=urlparse(origin).netloc: return route.abort()
            if u.path!="/api/try-on": return route.continue_()
            if req.method=="GET":return route.fulfill(json={"enabled":True,"left":2,"policy":"openai-standard-grid-v1","settings":{"sizes":sizes,"defaultSize":"3x4"}})
            data=req.post_data_json;calls.append(data);size=data["size"]
            board="data:image/jpeg;base64,"+base64.b64encode(image(1024,1024 if size=="3x3" else 1536)).decode()
            return route.fulfill(json={"size":size,"looks":data["looks"],"image":board,"left":1})
        ctx.route("**/*",intercept);p=ctx.new_page();p.goto(origin+"/try-on?for=hair&mode=colour",wait_until="domcontentloaded",timeout=90000)
        sample=p.locator("[data-studio-example]")
        for name in (("Μαλλιά","Νύχια","Μαλλιά") if lang=="el" else ("Hair","Nails","Hair")):
            p.get_by_role("tab",name=name,exact=True).click()
            strip=sample.locator("[data-studio-thumbnails]")
            expect(strip).to_be_visible()
            assert strip.locator("svg").count()==0 and strip.inner_text().strip()==""
            assert strip.locator(".emily-example-film").evaluate("(e)=>getComputedStyle(e).animationDuration")=="46s"
            sample.locator("summary").click()
            expect(strip).not_to_be_visible()
            cells=sample.locator("[data-sample-cell]")
            expect(cells).to_have_count(12)
            expect(cells.first).to_have_attribute("aria-label","Πριν" if lang=="el" else "Original")
            assert all(x>0 for x in cells.evaluate_all("async cells=>await Promise.all(cells.map(e=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i.naturalWidth);i.onerror=reject;i.src=e.style.backgroundImage.slice(5,-2)})))"))
            p.keyboard.press("Escape")
            expect(strip).to_be_visible()
        region=p.locator("[data-hair-grid]");picker=region.locator("input[type=color]");expect(picker).to_be_visible(timeout=45000)
        expect(region.locator("input[type=file]")).to_be_enabled(timeout=30000)
        if len(sizes)==1: assert region.get_by_role("button",name="3 × 4",exact=True).count()==0
        else: region.get_by_role("button",name="2 × 3",exact=True).click()
        region.locator("input[type=file]").set_input_files({"name":"portrait.jpg","mimeType":"image/jpeg","buffer":image(96,128)})
        consent=region.get_by_role("checkbox");consent.check()
        picker.fill("#adb6cc");expect(consent).not_to_be_checked()
        expect(region.get_by_text("#ADB6CC",exact=True)).to_be_visible()
        region.locator("summary").click();select=region.locator("select");select.first.select_option("butterfly");region.locator("summary").click()
        consent.check();region.get_by_role("button",name="Δημιουργία δοκιμής" if lang=="el" else "Create my looks").click()
        tiles=region.locator('button[aria-haspopup="dialog"]');expect(tiles).to_have_count(12 if lang=="el" else 6)
        for i in [0,2]:
            tiles.nth(i).click();d=p.get_by_role("dialog");expect(d).to_be_visible()
            href=d.locator('a[href^="/book?"]').get_attribute("href");assert "%23ADB6CC" in href and (i!=0 or "butterfly" in href)
            assert d.locator("img").evaluate("(e)=>e.naturalWidth")<1024
            if i==0: d.get_by_role("button").click()
            else:
                p.keyboard.press("Escape")
                p.wait_for_timeout(350)  # Catch a stray async Next.js navigation from the enclosing studio.
                assert "/try-on?" in p.url
            expect(d).not_to_be_visible()
        assert len(calls)==1 and calls[0]["colour"]=="#ADB6CC" and calls[0]["looks"][0]=="butterfly" and calls[0]["consent"] is True
        assert p.locator('[data-try-on-studio]').is_visible() and "mode=colour" not in p.url
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(lang,width,": single/allowed sizes, native custom colour, choice of cuts, reset consent, one edit, free cell zoom, booking note and Escape passed");ctx.close()
    browser.close()

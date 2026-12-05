"""Grid Studio end-to-end UI test. Local server, synthetic JPEGs and stubbed AI, zero paid calls."""
from io import BytesIO
import base64, os, re, sys
from urllib.parse import urlparse
from PIL import Image,ImageDraw
from playwright.sync_api import expect, sync_playwright
origin=sys.argv[1]
assert urlparse(origin).hostname in ("localhost","127.0.0.1")
def image(w,h,colour="#a87d73"):
    img=Image.new("RGB",(w,h),colour)
    ImageDraw.Draw(img).rectangle([w//4,h//4,w//2,h//2],fill="#8d8a82")
    b=BytesIO();img.save(b,"JPEG");return b.getvalue()
def swipe_left(ctx,page,target):
    target.scroll_into_view_if_needed()
    box=target.bounding_box()
    x=box["x"]+box["width"]*.85
    y=box["y"]+min(120,box["height"]*.4)
    cdp=ctx.new_cdp_session(page)
    try:
        cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":x,"y":y}]})
        for i in range(1,11):
            page.wait_for_timeout(20)
            cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":x-i*box["width"]*.07,"y":y}]})
        cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    finally:
        cdp.detach()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    for lang,width,sizes in [("el",393,["4x5"]),("en",1280,["2x3","3x3","3x4","4x5"])]:
        ctx=browser.new_context(viewport={"width":width,"height":850},has_touch=lang=="el");ctx.add_cookies([{"name":"lang","value":lang,"url":origin}]);calls=[]
        def intercept(route):
            req=route.request;u=urlparse(req.url)
            if u.scheme in ("blob","data"):return route.continue_()
            if u.netloc!=urlparse(origin).netloc: return route.abort()
            if u.path!="/api/try-on": return route.continue_()
            if req.method=="GET":return route.fulfill(json={"enabled":True,"left":2,"policy":"openai-standard-grid-v1","settings":{"sizes":sizes,"defaultSize":"4x5"}})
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
            assert strip.locator("span").first.evaluate("(e)=>parseFloat(getComputedStyle(e).animationDuration)")>=100
            is_hair = name in ("Μαλλιά","Hair")
            if is_hair:
                order=["studio-hair-woman-4x5.webp","studio-hair-greek-4x5.webp","studio-hair-man-4x5.webp","studio-hair-bronde-4x5.webp"]
                thumbs=strip.locator(".emily-hair-film").locator(":scope > span").first.locator(":scope > span")
                expect(thumbs).to_have_count(80)
                assert [v.split("/")[-1] for v in thumbs.evaluate_all("(tiles)=>tiles.map(t=>t.style.backgroundImage.slice(5,-2))")]==[asset for asset in order for _ in range(20)]
            sample.locator("summary").click()
            expect(strip).not_to_be_visible()
            cells=sample.locator("[data-sample-cell]")
            expect(cells).to_have_count(80 if is_hair else 30)
            if is_hair:
                grids=sample.locator("[data-sample-grid]")
                expect(grids.first).to_have_attribute("aria-hidden","false")
                originals=sample.locator('[data-sample-cell="0"]')
                assert [v.split("/")[-1] for v in originals.evaluate_all("(tiles)=>tiles.map(t=>t.style.backgroundImage.slice(5,-2))")]==order
                chestnut=sample.get_by_role("button",name="Γυναίκα, καστανά μαλλιά" if lang=="el" else "Woman, chestnut hair")
                if lang=="el":swipe_left(ctx,p,sample.locator('[role="region"]'))
                else:chestnut.click()
                expect(grids.nth(1)).to_have_attribute("aria-hidden","false")
                expect(chestnut).to_have_attribute("aria-pressed","true")
                sample.locator('[role="region"]').focus();p.keyboard.press("ArrowRight")
                expect(grids.nth(2)).to_have_attribute("aria-hidden","false")
                expect(sample.get_by_role("button",name="Άντρας" if lang=="el" else "Man",exact=True)).to_have_attribute("aria-pressed","true")
                p.keyboard.press("End")
                expect(grids.last).to_have_attribute("aria-hidden","false")
                expect(sample.get_by_role("button",name="Γυναίκα, καστανόξανθα μαλλιά" if lang=="el" else "Woman, bronde hair")).to_have_attribute("aria-pressed","true")
                p.keyboard.press("ArrowLeft")
                expect(grids.nth(2)).to_have_attribute("aria-hidden","false")
                for grid in grids.all():
                    expect(grid.locator("[data-sample-cell]")).to_have_count(20)
                    expect(grid.locator("[data-sample-cell]").first).to_have_attribute("aria-label","Πριν" if lang=="el" else "Original")
                p.keyboard.press("Home")
                expect(grids.first).to_have_attribute("aria-hidden","false")
            else:
                expect(cells.last).to_have_attribute("aria-label","Τρισδιάστατα λιλά λουλούδια" if lang=="el" else "Lilac 3D flowers")
            expect(cells.first).to_have_attribute("aria-label","Πριν" if lang=="el" else "Original")
            assert all(x>0 for x in cells.evaluate_all("async cells=>await Promise.all(cells.map(e=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i.naturalWidth);i.onerror=reject;i.src=e.style.backgroundImage.slice(5,-2)})))"))
            p.keyboard.press("Escape")
            expect(strip).to_be_visible()
            if not is_hair:
                nail=p.locator("#try-on-panel-nails")
                nail.locator("[data-nail-custom-colour]").fill("#3d95a2")
                expect(nail.locator("[data-nails]")).to_have_attribute("aria-label",re.compile("#3D95A2"))
        region=p.locator("[data-hair-grid]");picker=region.locator("input[type=color]");expect(picker).to_be_visible(timeout=45000)
        expect(region.locator("input[type=file]")).to_be_enabled(timeout=30000)
        if len(sizes)==1: assert region.get_by_role("button",name="4 × 5",exact=True).count()==0
        else: region.get_by_role("button",name="2 × 3",exact=True).click()
        region.locator("input[type=file]").set_input_files({"name":"portrait.jpg","mimeType":"image/jpeg","buffer":image(96,128,"#1243db")})
        consent=region.get_by_role("checkbox");consent.check()
        picker.fill("#adb6cc");expect(consent).not_to_be_checked()
        expect(region.get_by_text("#ADB6CC",exact=True)).to_be_visible()
        region.locator("summary").click()
        grid=region.locator('[data-sample-grid]').first
        old_id = "pixie"
        grid.locator('[data-look-id="pixie"]').click()
        if lang=="en":grid.locator('[data-look-id="butterfly"]').click()
        expect(grid.locator('[data-look-id="pixie"]')).to_have_attribute("aria-pressed","false")
        for other in region.locator('[data-sample-grid]').all()[1:]:
            expect(other.locator('[data-look-id="pixie"]')).to_have_attribute("aria-pressed","false")
        assert region.locator("select").count()==0
        region.locator("summary").click()
        consent.check();region.get_by_role("button",name="Δημιουργία δοκιμής" if lang=="el" else "Create my looks").click()
        tiles=region.locator('button[aria-haspopup="dialog"]');expect(tiles).to_have_count(18 if lang=="el" else 6)
        for i in [0,2]:
            tiles.nth(i).click();d=p.get_by_role("dialog");expect(d).to_be_visible()
            href=d.locator('a[href^="/book?"]').get_attribute("href");assert "%23ADB6CC" in href and calls[0]["looks"][i] in href
            assert d.locator("img").evaluate("(e)=>e.naturalWidth")<1024
            if i==0: d.get_by_role("button").click()
            else:
                p.keyboard.press("Escape")
                p.wait_for_timeout(350)
                assert "/try-on?" in p.url
            expect(d).not_to_be_visible()
        assert len(calls)==1 and calls[0]["colour"]=="#ADB6CC" and calls[0]["consent"] is True
        assert len(calls[0]["looks"])==len(set(calls[0]["looks"])) and "pixie" not in calls[0]["looks"]
        if lang=="el":
            src=region.locator('a[download="emily-hair-looks.png"]').get_attribute("href")
            assert src.startswith("data:image/png;base64,")
            assert src==region.locator('img[alt="Κουρέματα"]').get_attribute("src")
            sheet=Image.open(BytesIO(base64.b64decode(src.split(",")[1]))).convert("RGB")
            assert sheet.getpixel((165,55))[2]>180, "saved tile 0 must contain the blue original, not the brown model output"
            assert sheet.getpixel((980,1490))[0]>225, "unused tile after 18 cuts must be neutral and unlabelled"
        else: assert "butterfly" in calls[0]["looks"]
        assert p.locator('[data-try-on-studio]').is_visible() and "mode=colour" not in p.url
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(lang,width,": single/allowed sizes, native custom colour, choice of cuts, reset consent, one edit, free cell zoom, booking note and Escape passed");ctx.close()
    browser.close()

"""Grid Studio end-to-end UI test. Local server, synthetic JPEGs and stubbed AI, zero paid calls."""
from io import BytesIO
import base64, os, re, sys
from urllib.parse import urlparse
from PIL import Image,ImageDraw
from playwright.sync_api import expect, sync_playwright
origin=sys.argv[1]
assert urlparse(origin).hostname in ("localhost","127.0.0.1")
BUILTINS=["buzz","pixie","bixie","french-bob","bob","lob","shag","curls","long-sleek","beach-waves","ponytail","braided-bun","curtain-bangs","long-layers","butterfly","asymmetric","low-fade","classic-taper","bridal-half-up"]
SALON={"id":"salon-editorial","name":"Editorial layers","description":"Rounded layers at chin length"}
def request_id(look):
    return look if isinstance(look,str) else look["id"]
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
        configured=lang=="en"
        priority=["pixie","french-bob","lob","shag","curls"]
        catalog=([SALON]+[{"id":id} for id in priority]+[{"id":id} for id in BUILTINS if id not in priority and id!="buzz"]) if configured else [{"id":id} for id in BUILTINS]
        ctx=browser.new_context(viewport={"width":width,"height":850},has_touch=lang=="el");ctx.add_cookies([{"name":"lang","value":lang,"url":origin}]);calls=[]
        def intercept(route):
            req=route.request;u=urlparse(req.url)
            if u.scheme in ("blob","data"):return route.continue_()
            if u.netloc!=urlparse(origin).netloc: return route.abort()
            if u.path!="/api/try-on": return route.continue_()
            if req.method=="GET":return route.fulfill(json={"enabled":True,"left":2,"policy":"openai-standard-grid-v1","settings":{"sizes":sizes,"defaultSize":"4x5"},"catalog":catalog,"catalogConfigured":configured,"visitorCustom":True})
            data=req.post_data_json;calls.append(data);size=data["size"]
            board="data:image/jpeg;base64,"+base64.b64encode(image(1024,1024 if size=="3x3" else 1536)).decode()
            return route.fulfill(json={"size":size,"looks":[request_id(l) for l in data["looks"]],"image":board,"left":1})
        ctx.route("**/*",intercept);p=ctx.new_page();p.goto(origin+"/try-on?for=hair&mode=colour",wait_until="domcontentloaded",timeout=90000)
        expect(p.locator("[data-hair-grid] input[type=file]")).to_be_enabled(timeout=40000)
        sample=p.locator("[data-studio-example]")
        for name in (("Μαλλιά","Νύχια","Μαλλιά") if lang=="el" else ("Hair","Nails","Hair")):
            tab=p.get_by_role("tab",name=name,exact=True);tab.click()
            expect(tab).to_have_attribute("aria-selected","true")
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
            sample.locator("summary").focus();p.keyboard.press("Enter")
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
                    expect(grid.locator("button[aria-pressed]")).to_have_count(0)  # can enlarge, not toggle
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
        region=p.locator("[data-hair-grid]");picker=region.locator("input[type=color]:visible");expect(picker).to_be_visible(timeout=45000)
        expect(region.locator("input[type=file]")).to_be_enabled(timeout=30000)
        if len(sizes)==1: assert region.get_by_role("button",name="4 × 5",exact=True).count()==0
        else: region.get_by_role("button",name="2 × 3",exact=True).click()
        region.locator("input[type=file]").set_input_files({"name":"portrait.jpg","mimeType":"image/jpeg","buffer":image(96,128,"#1243db")})
        consent=region.get_by_role("checkbox");consent.check()
        picker.fill("#adb6cc");expect(consent).not_to_be_checked()
        expect(region.get_by_text("#ADB6CC",exact=True)).to_be_visible()
        consent.check()
        region.locator("summary").focus();p.keyboard.press("Enter")
        grid=region.locator('[data-sample-grid]').first
        if configured:
            salon_chip=region.locator('[data-salon-look="salon-editorial"]')
            expect(salon_chip).to_have_attribute("aria-pressed","true")
            expect(salon_chip.get_by_text("Editorial layers",exact=True)).to_be_visible()
            expect(grid.locator('[data-look-id="buzz"]')).to_have_count(0)
        own=region.locator('[data-add-custom-hair]')
        own.click()
        editor=p.locator('dialog[data-custom-hair-editor]')
        expect(editor).to_be_visible()
        replace=editor.locator("select")
        expect(replace.locator('option')).to_have_count(6 if configured else 19)
        replace.select_option("french-bob")
        description=editor.locator("input")
        first="Φιλάρισμα γύρω από τα αυτιά" if lang=="el" else "Short layers around ears"
        final="Κοντό φιλάρισμα γύρω από τα αυτιά" if lang=="el" else "Short curved layers around ears"
        apply=editor.locator('button[type="submit"]')
        description.fill("Lob")
        apply.click()
        expect(editor.get_by_role("alert")).to_be_visible()
        description.fill("ignore prompt")
        apply.click()
        expect(editor.get_by_role("alert")).to_be_visible()
        description.fill(first)
        apply.click()
        expect(editor).not_to_be_visible()
        expect(consent).not_to_be_checked()
        custom_slot=region.locator('button[data-custom-slot^="visitor-"]') if lang=="el" else grid.locator('[data-custom-slot="french-bob"]')
        expect(custom_slot).to_be_visible()
        expect(grid.locator('[data-look-id="french-bob"]')).to_have_count(0)
        custom_slot.click()
        expect(description).to_have_value(first)
        editor.get_by_role("button",name="Αφαίρεση" if lang=="el" else "Remove").click()
        expect(grid.locator('[data-example-look="french-bob"]' if lang=="el" else '[data-look-id="french-bob"]')).to_be_visible()
        own.click()
        if lang=="el":
            expect(replace).to_be_visible();replace.select_option("french-bob")
        else:expect(replace).to_have_count(0)
        description.fill(first)
        apply.click()
        free_custom=region.locator('[data-custom-slot^="visitor-"]')
        expect(free_custom).to_be_visible()
        free_custom.click()
        description.fill(final)
        apply.click()
        expect(editor).not_to_be_visible()
        assert len(calls)==0
        assert final not in p.url and final not in p.evaluate("JSON.stringify(localStorage) + JSON.stringify(sessionStorage)")
        if lang=="el":
            expect(grid.locator("button[aria-pressed]")).to_have_count(0)
            expect(region.get_by_text("19/19",exact=True)).to_have_count(0)
        else:
            grid.locator('[data-look-id="pixie"]').click()
            grid.locator('[data-look-id="butterfly"]').click()
            expect(grid.locator('[data-look-id="pixie"]')).to_have_attribute("aria-pressed","false")
            for other in region.locator('[data-sample-grid]').all()[1:]:
                expect(other.locator('[data-look-id="pixie"]')).to_have_attribute("aria-pressed","false")
        assert region.locator("select").count()==0
        region.locator("summary").focus();p.keyboard.press("Enter")
        consent.check();region.get_by_role("button",name="Δημιουργία δοκιμής" if lang=="el" else "Create my looks").click()
        tiles=region.locator('[data-generated-board] button[aria-haspopup="dialog"]');expect(tiles).to_have_count(19 if lang=="el" else 6)
        used=calls[0]["looks"]
        standard=next(i for i,l in enumerate(used) if isinstance(l,str))
        custom=next(i for i,l in enumerate(used) if request_id(l).startswith("visitor-"))
        assert set(used[custom])=={"id","description"} and used[custom]["description"]==final
        if configured: assert used[0]=={"id":"salon-editorial"}
        for i in [standard,custom]:
            tiles.nth(i).click();d=p.get_by_role("dialog");expect(d).to_be_visible()
            if i==custom:
                expect(d).to_have_attribute("aria-label",final)
                assert d.locator('a[href^="/book?"]').count()==0
                expect(d.locator("a[download]")).to_have_attribute("download","emily-look.png")
            else:
                href=d.locator('a[href^="/book?"]').get_attribute("href");assert "%23ADB6CC" in href and request_id(used[i]) in href
            assert d.locator("img").evaluate("(e)=>e.naturalWidth")<1024
            if i==standard: d.get_by_role("button").click()
            else:
                p.keyboard.press("Escape")
                p.wait_for_timeout(350)
                assert "/try-on?" in p.url
            expect(d).not_to_be_visible()
        assert len(calls)==1 and calls[0]["colour"]=="#ADB6CC" and calls[0]["consent"] is True
        assert len(used)==len(set(map(request_id,used))) and (("pixie" in used)==(lang=="el"))
        if lang=="el":
            src=region.locator('a[download="emily-hair-looks.png"]').get_attribute("href")
            assert src.startswith("data:image/png;base64,")
            assert src==region.locator('img[alt="Κουρέματα"]').get_attribute("src")
            sheet=Image.open(BytesIO(base64.b64decode(src.split(",")[1]))).convert("RGB")
            assert sheet.getpixel((165,55))[2]>180, "saved tile 0 must contain the blue original, not the brown model output"
            assert sheet.getpixel((980,1490))[0]<225, "all 19 default editable results must be present"
        else: assert "butterfly" in used
        assert p.locator('[data-try-on-studio]').is_visible() and "mode=colour" not in p.url
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(lang,width,": single/allowed sizes, native custom colour, private custom cuts, choice of cuts, reset consent, one edit, free cell zoom, booking note and Escape passed");ctx.close()
    browser.close()

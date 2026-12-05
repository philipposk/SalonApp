"""Desktop/mobile browser regression with real on-device WASM and a stubbed paid response."""
from io import BytesIO
from pathlib import Path
import base64, os, re, sys
from urllib.parse import urlparse
from PIL import Image
from playwright.sync_api import expect, sync_playwright

origin = sys.argv[1]
assert urlparse(origin).hostname in ("127.0.0.1", "localhost")
public = Path(__file__).resolve().parents[1] / "public"
source = Image.open(public / "studio-hair-bronde-4x5.webp").convert("RGB")
contact = source.resize((1024, 1536))
orig = source.crop((0, 0, source.width//4, source.height//5))
def jpeg(img):
    buf = BytesIO()
    img.save(buf, "JPEG", quality=94)
    return buf.getvalue()
board_response = "data:image/jpeg;base64," + base64.b64encode(jpeg(contact)).decode()
styles = ["buzz","pixie","bixie","french-bob","bob","lob","shag","curls","long-sleek","beach-waves","ponytail","braided-bun","curtain-bangs","long-layers","butterfly","asymmetric","low-fade","classic-taper","bridal-half-up"]
compare = """async ([before,after])=>{
 const pix=async src=>{
  const im=new Image();im.src=src;await im.decode();
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
  const g=c.getContext('2d');g.drawImage(im,0,0);
  return [im.width,im.height,g.getImageData(0,0,im.width,im.height).data];
 };
 const [w,h,a]=await pix(before),[ww,hh,b]=await pix(after);
 if(w!==ww||h!==hh)return false;
 let original=0, other=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=4*(y*w+x);let d=0;
  for(let k=0;k<4;k++)d+=Math.abs(a[i+k]-b[i+k]);
  if(!d)continue;
  if(x<Math.round(w/4)&&y<Math.round(h/5))original++;
  else if(d>10)other++;
 }
 return {original,other};
}"""

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"])
    for lang,width in [("el",393),("en",1280)]:
        context=browser.new_context(viewport={"width":width,"height":850},has_touch=width==393)
        context.add_cookies([{"name":"lang","value":lang,"url":origin}])
        posted,wasm,packs=[],[],[]
        def intercept(route):
            req=route.request;u=urlparse(req.url)
            if u.scheme in ("blob","data"):return route.continue_()
            if u.netloc!=urlparse(origin).netloc: return route.abort()
            if u.path.startswith("/models/hair-boards/"):packs.append(u.path)
            if u.path.startswith("/mediapipe/") or u.path.endswith("hair-segmenter-v1.tflite"):wasm.append(u.path)
            if u.path!="/api/try-on": return route.continue_()
            if req.method=="GET":return route.fulfill(json={"enabled":True,"left":1,"policy":"openai-standard-grid-v1","settings":{"sizes":["4x5"],"defaultSize":"4x5"},"catalog":[{"id":s} for s in styles],"catalogConfigured":False,"visitorCustom":True})
            body=req.post_data_json;posted.append(body)
            return route.fulfill(json={"size":"4x5","looks":[s if isinstance(s,str) else s["id"] for s in body["looks"]],"image":board_response,"left":0})
        context.route("**/*",intercept)
        page=context.new_page();page.goto(origin+"/try-on?for=hair",wait_until="domcontentloaded",timeout=90000)
        expo=page.locator("[data-hair-grid] [data-studio-example]")
        expect(expo.locator("[data-local-hair-colour]")).not_to_be_visible()
        expect(page.locator("[data-hair-grid] input[type=file]")).to_be_enabled()
        assert not wasm and not packs and not posted
        expo.locator("summary").focus();page.keyboard.press("Enter")
        palette=expo.locator("[data-local-hair-colour]")
        expect(palette).to_be_visible()
        visible_grid=expo.locator('[data-sample-grid][aria-hidden=false]')
        unchanged=visible_grid.locator('[data-sample-cell="0"]')
        cell=visible_grid.locator('[data-sample-cell="1"]')
        old=unchanged.evaluate("(e)=>e.style.backgroundImage")
        assert "studio-hair-woman" in old
        palette.locator('[data-local-shade="#ABB7C9"]').click()
        expect(cell).to_have_css("background-image",re.compile(r"blob:"),timeout=45000)
        recolored=cell.evaluate("(e)=>e.style.backgroundImage.slice(5,-2)")
        assert unchanged.evaluate("(e)=>e.style.backgroundImage")==old
        pixels=page.evaluate(compare,[old[5:-2],recolored])
        assert pixels["original"]==0 and pixels["other"]>2000,pixels
        first_wasm,first_packs=len(wasm),len(packs)
        palette.locator('[data-local-shade="#257C55"]').click()
        expect(cell).not_to_have_css("background-image",'url("' +recolored+ '")',timeout=20000)
        expect(cell).to_have_css("background-image",re.compile(r"blob:"),timeout=20000)
        assert len(wasm)==first_wasm and len(packs)==first_packs and not posted
        if os.getenv("EXPECT_PACK"): assert not wasm,wasm
        expo.locator("summary").focus();page.keyboard.press("Enter")
        area=page.locator("[data-hair-grid]")
        area.locator("input[type=file]").set_input_files({"name":"portrait.jpg","mimeType":"image/jpeg","buffer":jpeg(orig)})
        consent=area.get_by_role("checkbox");expect(consent).to_be_enabled();consent.check()
        area.get_by_role("button",name="Δημιουργία δοκιμής" if lang=="el" else "Create my looks").click()
        board=area.locator("[data-generated-board]");expect(board).to_be_visible(timeout=50000)
        assert len(posted)==1
        img=board.locator("img").first
        old_board=img.get_attribute("src")
        result_palette=area.locator("[data-local-hair-colour]").last
        first_wasm=len(wasm)
        result_palette.locator('[data-local-shade="#EDE9E7"]').click()
        expect(img).to_have_attribute("src",re.compile(r"^blob:"),timeout=45000)
        new_board=img.get_attribute("src")
        delta=page.evaluate(compare,[old_board,new_board])
        assert delta["original"]==0 and delta["other"]>2000,delta
        expect(board.locator('[aria-label="Πριν"]' if lang=="el" else '[aria-label="Original"]')).to_be_visible()
        assert len(posted)==1
        assert area.locator('a[download]').first.get_attribute("href")==new_board
        result_palette.locator('[data-local-shade="#83563F"]').click()
        expect(img).not_to_have_attribute("src",new_board,timeout=20000)
        expect(img).to_have_attribute("src",re.compile(r"^blob:"),timeout=20000)
        assert len(wasm)-first_wasm<=3 and len(posted)==1
        print(lang,width,"unchanged first cell; coloured",pixels["other"],delta["other"],"sample/generated pixels; API calls:",len(posted))
        context.close()
    browser.close()

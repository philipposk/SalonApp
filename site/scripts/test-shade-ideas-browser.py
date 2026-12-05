"""Actual local app + bundled face model; no remote network, no paid calls or real portraits."""
from io import BytesIO
from pathlib import Path
import base64, os, re, sys
from urllib.parse import urlparse
from PIL import Image
from playwright.sync_api import expect, sync_playwright
origin=sys.argv[1]
assert urlparse(origin).hostname in ("localhost","127.0.0.1")
root=Path(__file__).resolve().parents[1]
builtin=["buzz","pixie","bixie","french-bob","bob","lob","shag","curls","long-sleek","beach-waves","ponytail","braided-bun","curtain-bangs","long-layers","butterfly","asymmetric","low-fade","classic-taper","bridal-half-up"]
def jpg(im):
 b=BytesIO();im.convert("RGB").save(b,"JPEG",quality=95);return b.getvalue()
board=Image.open(root/"public/studio-hair-woman-4x5.webp").resize((1024,1536))
photo=Image.open(root/"public/studio-hair-sample-original.webp")
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),args=["--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"])
 for lang,width,empty in [("el",393,False),("en",1280,True)]:
  ctx=br.new_context(viewport={"width":width,"height":850});ctx.add_cookies([{"name":"lang","value":lang,"url":origin}]); calls=[];seen=[];custom=lang=="el"
  def intercept(route):
   req=route.request;u=urlparse(req.url)
   if u.scheme in ("blob","data"):return route.continue_()
   if u.netloc!=urlparse(origin).netloc: return route.abort()
   if "face-landmarker-v1" in u.path:seen.append(u.path)
   if u.path!="/api/try-on": return route.continue_()
   if req.method=="GET":return route.fulfill(json={"enabled":True,"left":1,"policy":"openai-standard-grid-v1","settings":{"sizes":["4x5"],"defaultSize":"4x5"},"catalog":[{"id":i} for i in builtin],"catalogConfigured":False,"visitorCustom":custom})
   args=req.post_data_json;calls.append(args)
   return route.fulfill(json={"size":"4x5","looks":args["looks"],"left":0,"image":"data:image/jpeg;base64,"+base64.b64encode(jpg(board)).decode()})
  ctx.route("**/*",intercept);p=ctx.new_page()
  p.goto(origin+"/try-on?for=hair",wait_until="domcontentloaded",timeout=120000)
  p.get_by_role("tab",name="Μαλλιά" if lang=="el" else "Hair",exact=True).click()
  r=p.locator("[data-hair-grid]");expect(r.locator("[data-suggest-shade]")).to_have_attribute("aria-pressed","true");expect(r.locator("input[type=file]")).to_be_enabled()
  r.locator("summary").focus();p.keyboard.press("Enter")
  if custom:
   expect(r.locator("[data-add-custom-hair]")).to_be_visible()
   r.locator("[data-add-custom-hair]").click();expect(r.locator('dialog input')).to_have_attribute("placeholder","π.χ. κοντό καρέ");p.keyboard.press("Escape")
  else:expect(r.locator("[data-add-custom-hair]")).to_have_count(0)
  r.locator("summary").focus();p.keyboard.press("Enter")
  r.locator("input[type=file]").set_input_files({"name":"portrait.jpg","mimeType":"image/jpeg","buffer":jpg(Image.new("RGB",(192,256),"#050508") if empty else photo)})
  status=r.locator("fieldset p[role=status]")
  expect(status).to_have_text(re.compile("(Πρόταση για σένα:|Ουδέτερη πρόταση:|Neutral suggestion:)"),timeout=35000)
  first=status.inner_text()
  assert not calls,"choosing colour must incur no API calls"
  if empty:assert first.startswith("Neutral suggestion:")
  r.get_by_role("checkbox").check();r.get_by_role("button",name="Δημιουργία δοκιμής" if lang=="el" else "Create my looks").click()
  expect(r.locator("[data-shade-ideas]")).to_be_visible(timeout=20000)
  assert len(calls)==1 and calls[0]["colour"] in ["honey","espresso","chestnut"] and "suggest" not in calls[0].values()
  expect(r.locator("[data-shade-ideas] i")).to_have_count(2)
  assert len(r.locator("[data-shade-ideas] button, [data-shade-ideas] a").all())==0
  assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
  assert seen,"bundled face model must actually be loaded"
  print(lang,width,first,r.locator("[data-shade-ideas]").inner_text().replace("\n"," / "),calls[0]["colour"],"one mocked image edit",flush=True)
  ctx.close()
 br.close()

"""Fixed sheet: tapped example opens at the exact original index without selecting a haircut."""
import os,sys
from urllib.parse import urlparse
from playwright.sync_api import expect,sync_playwright
origin=sys.argv[1]
assert urlparse(origin).hostname in ("localhost","127.0.0.1")
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
 for width in [393,1280]:
  ctx=br.new_context(viewport={"width":width,"height":850},reduced_motion="reduce");ctx.add_cookies([{"name":"lang","value":"en","url":origin}])
  ctx.route("**/*",lambda route:route.continue_() if urlparse(route.request.url).netloc==urlparse(origin).netloc else route.abort())
  p=ctx.new_page();p.goto(origin+"/try-on?for=hair",wait_until="domcontentloaded",timeout=120000)
  p.get_by_text("Personal previews are unavailable right now.").wait_for();p.get_by_role("tab",name="Hair").click();sample=p.locator("details[data-studio-example]")
  sample.locator('[data-film-cell="2"]').first.click()
  d=p.locator('dialog[data-studio-photo-viewer][open]');expect(d).to_be_visible()
  rail=d.locator('[data-viewer-track]')
  def verify(i,slot):
   expect(d.locator('[data-viewer-slide="'+str(slot)+'"][data-photo-index="'+str(i)+'"]')).to_have_attribute("aria-hidden","false")
   p.wait_for_function("(x)=>Math.round(x[0].scrollLeft/x[0].clientWidth)===x[1]",arg=[rail.element_handle(),slot])
  verify(2,80);p.keyboard.press("ArrowRight");verify(3,81)
  p.keyboard.press("ArrowLeft");verify(2,80);p.keyboard.press("ArrowLeft");verify(1,79);p.keyboard.press("Escape")
  expect(d).to_have_count(0);expect(sample).to_have_attribute("open","")
  grid=sample.locator("[data-sample-grid]").first
  expect(grid.locator("button[aria-pressed]")).to_have_count(0);grid.locator("[data-sample-cell='18']").click()
  verify(18,80);p.keyboard.press("ArrowRight");verify(19,81)
  p.keyboard.press("ArrowRight");verify(20,82)
  if width==1280:
   box=rail.bounding_box();x=box["x"]+box["width"]*.85;y=box["y"]+box["height"]*.5
   p.mouse.move(x,y);p.mouse.down();p.mouse.move(x-box["width"]*.8,y,steps=6);p.mouse.up();verify(21,83)
  d.get_by_role("button",name="Close",exact=True).click();expect(d).to_have_count(0)
  expect(grid.locator("[data-sample-cell='18']")).to_be_focused()
  # Completing a lap in either direction returns to 18 and closes viewer + grid.
  for key,slot in [("End",160),("Home",0)]:
   if sample.get_attribute("open") is None:sample.locator("summary").press("Space")
   grid.locator("[data-sample-cell='18']").click()
   p.keyboard.press(key);verify(18,slot)
   expect(d).to_have_count(0);assert sample.get_attribute("open") is None
  assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
  ctx.close();print(f"Hair sample viewer passed {width}px",flush=True)
 br.close()

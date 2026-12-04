"""Local homepage layout test with a mock settings response.

Start the site with:
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3971 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture-key npm run dev -- --hostname 127.0.0.1 --port 3970
Then run: python3 scripts/test-home-presentation-browser.py
Set CHROMIUM_PATH if using a non-default Chromium executable.
"""
from playwright.sync_api import sync_playwright,expect
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json,threading,os
ORIGIN="http://127.0.0.1:3970"
state={"default":True}
class Fixture(BaseHTTPRequestHandler):
 def log_message(self,*_): pass
 def do_GET(self):
  data={"about":"Legacy English","simple":False}
  if not state["default"]:data["home_presentation"]={"layout":"below","top":"nails","hairSize":"large","nailsSize":"small"}
  body=json.dumps([{"data":data}] if "/site_settings" in self.path else []).encode()
  self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
backend=ThreadingHTTPServer(("127.0.0.1",3971),Fixture)
threading.Thread(target=backend.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
 for viewport,is_default,reduced in [(874,True,False),(744,True,False),(874,False,False),(744,False,False),(744,True,True)]:
  state["default"]=is_default
  c=b.new_context(viewport={"width":402,"height":viewport},device_scale_factor=3,is_mobile=True,has_touch=True,reduced_motion="reduce" if reduced else "no-preference")
  p=c.new_page();p.route("**/*",lambda r:r.continue_() if r.request.url.startswith(ORIGIN) else r.abort())
  p.goto(ORIGIN+("/" if reduced else "/?fx=force"))
  if not reduced:p.locator("#hair-gallery .fx-ring-stage[style*='rotateY']").wait_for(state="attached")
  else:expect(p.locator("#hair-gallery [data-gallery-layout=compact-wheel]")).to_be_visible()
  hair=p.locator("#hair-gallery");nails=p.locator("#gallery");cta=p.locator(".salon-landing__book")
  assert p.evaluate("window.innerWidth")==402, p.evaluate("window.innerWidth")
  assert p.evaluate("document.documentElement.scrollWidth")==402
  H=hair.bounding_box();N=nails.bounding_box();C=cta.bounding_box();cy=(C["y"]+C["height"]/2)/viewport
  print(viewport,is_default,reduced,"Hair",H["y"],H["height"],"button",round(cy,2),"Nails",N["y"],N["height"])
  assert max(H["y"]+H["height"],N["y"]+N["height"],C["y"]+C["height"])<=viewport
  assert p.locator("main a[href='/book']").count()==1
  if is_default:
   assert H["y"] < C["y"] < N["y"] and .30 < cy < .49
  else:
   assert C["y"] < N["y"] < H["y"] and cy < .24
  if not reduced:
   h=hair.locator(".fx-ring").evaluate("el=>parseFloat(el.style.getPropertyValue('--card'))")
   n=nails.locator(".fx-ring").evaluate("el=>parseFloat(el.style.getPropertyValue('--card'))")
   if is_default: assert .78<h/n<.82,(h,n)
   else: assert h>n,(h,n)
  c.close()

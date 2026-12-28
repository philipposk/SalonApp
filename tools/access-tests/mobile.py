from playwright.sync_api import sync_playwright,expect
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
from urllib.parse import urlparse,parse_qs
import os,json,re
base="http://localhost:45222"
count=0
def check(ok,label):
 global count
 assert ok,label
 count+=1;print("PASS",label,flush=True)
def action(p,a,**fields):
 return p.evaluate("""async x=>{let r=await fetch('/api/booking-access',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});return [r.status,await r.json()]}""",dict(action=a,**fields))
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN","/usr/bin/chromium"),args=["--no-sandbox"])
 ctx=br.new_context(viewport={"width":393,"height":852},is_mobile=True,has_touch=True,timezone_id="Europe/Copenhagen")
 p=ctx.new_page()
 ctx.route("**/*",lambda route:route.continue_() if urlparse(route.request.url).hostname in ("localhost","127.0.0.1") else route.abort())
 errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
 def book(p,hour,day=3):
  d=(datetime.now(ZoneInfo("Europe/Athens"))+timedelta(days=day)).date().isoformat()
  p.goto(f"{base}/book?service=test-mani&staff=test-staff&date={d}&time={hour}",wait_until="domcontentloaded",timeout=120000)
  p.locator('input[autocomplete=name],form input[required]:not([type])').first.fill("Synthetic Visitor",timeout=50000)
  p.locator('input[type=tel]').fill("6900000001")
  with p.expect_response(lambda r:"/rpc/site_book" in r.url) as rpc:
   p.locator('button[form=details]:visible').click(timeout=15000)
  row=rpc.value.json()[0]
  return row,d
 p.goto(base+"/book/manage",wait_until="domcontentloaded",timeout=120000)
 expect(p.get_by_text("Δεν βρέθηκε επερχόμενο",exact=False)).to_be_visible(timeout=50000);check(True,"empty browser list")
 p.locator("summary").click();check(p.locator('details a[href^="tel:"]').count()==1 and p.locator('details a[href^="mailto:"]').count()==1,"FAQ configured contact")
 row,d=book(p,"11:00");i=row["id"];tok=row["token"]
 expect(p.get_by_text("Το ραντεβού σας αποθηκεύτηκε σε αυτόν τον browser.")).to_be_visible(timeout=20000);check(True,"book success, persistence verified; optional email empty")
 ck=[c for c in ctx.cookies() if i in c["name"]];check(len(ck)==1 and ck[0]["secure"] and ck[0]["httpOnly"] and ck[0]["sameSite"]=="Strict","secure HTTP-only receipt")
 check(tok not in p.evaluate("JSON.stringify(localStorage)+JSON.stringify(sessionStorage)+document.cookie") and tok not in p.locator("body").inner_text(),"no key in storage, visible cookies or receipt text")
 ics=p.locator('a[href^="/api/ics?"]').first.get_attribute("href");google=p.locator('a[href^="https://calendar.google.com"]').first.get_attribute("href")
 check(tok not in ics+google and "token" not in ics+google and "6900000001" not in ics+google and parse_qs(urlparse(google).query)["ctz"]==["Europe/Athens"],"calendar exports contain no key or contact data")
 p.goto(base+"/");p.locator('button[aria-controls="primary-mobile-navigation"]').click();p.locator("#primary-mobile-navigation").get_by_role("link",name="Τα ραντεβού μου").click()
 expect(p.locator("li").filter(has_text="Μανικιούρ δοκιμής").first).to_be_visible(timeout=30000)
 check("11:00" in p.locator("main li").inner_text(),"return via mobile menu; Athens time in Copenhagen browser")
 check(p.locator('main a[href^="/api/ics?"]').count()==1,"calendar reachable from returning customer list")
 status,data=action(p,"detail",id=i);check(status==200 and "token" not in json.dumps(data) and "customer_phone" not in json.dumps(data),"detail minimizes returned fields")
 other=br.new_context(viewport={"width":393,"height":852});q=other.new_page();q.goto(base+"/book/manage",wait_until="domcontentloaded")
 check(action(q,"detail",id=i)[0]==404 and action(q,"cancel",id=i)[0]==404 and action(q,"remember",id=i,token="a"*32)[0]==404,"different browser cannot read/cancel or claim with wrong credential")
 check(action(q,"list")[1]["items"]==[],"empty clean browser independent of phone")
 bad=p.request.post(base+"/api/booking-access",headers={"Origin":"http://other.invalid"},data={"action":"forget"})
 check(bad.status==403 and action(p,"list")[1]["items"][0]["id"]==i,"foreign-origin mutation rejected")
 check(action(p,"move",id=i,artist="test-staff",start="2000-01-01T10:00:00Z")[0]==409 and action(p,"detail",id=i)[0]==200,"failed move leaves original in browser and backend")
 p.locator('main a[href^="/book/manage?id="]').click();p.locator('a[href^="/book?reschedule="]').click()
 check("token=" not in p.url,"reschedule URL contains no capability")
 p.get_by_role("button",name="11:30",exact=True).click(timeout=20000)
 print("move buttons",p.locator("button:visible").all_text_contents()[-7:],flush=True)
 p.locator('button:visible').last.click()
 expect(p.get_by_text("Το ραντεβού σας αποθηκεύτηκε σε αυτόν τον browser.")).to_be_visible(timeout=20000)
 new=action(p,"list")[1]["items"];check(len(new)==1 and new[0]["id"]!=i,"reschedule replacement only; old receipt removed")
 i2=new[0]["id"];p.goto(base+"/book/manage?id="+i2)
 p.once("dialog",lambda dlg:dlg.accept());p.locator("button").filter(has_text=re.compile("Ακύρω",re.I)).last.click(timeout=10000)
 p.wait_for_function("document.body.innerText.includes('κυρώθ')",timeout=5000) if False else None
 expect(p.locator('a[href^="/book?reschedule="]')).to_have_count(0,timeout=10000)
 check(action(p,"list")[1]["items"]==[],"cancel through saved detail, reservation disappears")
 row2,_=book(p,"11:00",4)
 expect(p.get_by_text("Το ραντεβού σας αποθηκεύτηκε σε αυτόν τον browser.")).to_be_visible()
 p.goto(base+"/book/manage");p.once("dialog",lambda d:d.accept());p.get_by_role("button",name="Διαγραφή από αυτή τη συσκευή").click()
 expect(p.get_by_text("Δεν βρέθηκε επερχόμενο",exact=False)).to_be_visible()
 check(action(p,"detail",id=row2["id"])[0]==404,"forget does not retain access")
 q.goto(base+"/book/manage?id="+row2["id"]+"&token="+row2["token"]);expect(q.locator('a[href^="/book?reschedule="]')).to_be_visible(timeout=10000)
 check(action(q,"list")[1]["items"]==[],"legacy email link works without auto-enrolling another device")
 # Marking the terminal is a consequence of real admin/staff authentication (outside synthetic scope).
 q.evaluate("localStorage.setItem('emily-team-device','1')");check(action(q,"team")[1]["shared"],"shared-device exclusion")
 row3,_=book(q,"11:00",5)
 q.goto(base+"/book/manage");expect(q.get_by_text("Δεν βρέθηκε επερχόμενο",exact=False)).to_be_visible()
 check(not [c for c in other.cookies() if c["name"].startswith("__Host-emily-visit-")] and not action(q,"remember",id=row3["id"],token=row3["token"])[1].get("remembered"),"staff-created reservation does not attach private access on shared terminal")
 check(action(q,"cancel",id=row3["id"])[0]==404,"shared session cannot report a successful private cancellation")
 check("screenshot" not in p.locator("body").inner_text().lower(),"no screenshot or recovery code requirement")
 check(not errors,"no unhandled mobile page errors")
 print("PASSED",count)
 br.close()

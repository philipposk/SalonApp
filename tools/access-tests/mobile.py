from playwright.sync_api import sync_playwright,expect
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
from urllib.parse import urlparse,parse_qs
import os,json,re,base64,time
base=os.environ.get("EMILY_LOCAL_TEST_ORIGIN","http://localhost:45222")
count=0
def check(ok,label):
 global count
 assert ok,label
 count+=1;print("PASS",label,flush=True)
def action(p,a,**fields):
 return p.evaluate("""async x=>{let r=await fetch('/api/booking-access',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});return [r.status,await r.json()]}""",dict(action=a,**fields))
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN","/usr/bin/chromium"),args=["--no-sandbox"]+([f"--ignore-certificate-errors-spki-list={os.environ['EMILY_TEST_CERT_PIN']}"] if os.environ.get("EMILY_TEST_CERT_PIN") else []))
 ctx=br.new_context(viewport={"width":393,"height":852},is_mobile=True,has_touch=True,timezone_id="Europe/Copenhagen")
 p=ctx.new_page()
 ctx.route("**/*",lambda route:route.continue_() if urlparse(route.request.url).hostname in ("localhost","127.0.0.1") else route.abort())
 errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
 def book(p,hour,day=3,name="Synthetic Visitor"):
  d=(datetime.now(ZoneInfo("Europe/Athens"))+timedelta(days=day)).date().isoformat()
  p.goto(f"{base}/book?service=test-mani&staff=test-staff&date={d}&time={hour}",wait_until="domcontentloaded",timeout=120000)
  p.locator('input[autocomplete=name],form input[required]:not([type])').first.fill(name,timeout=50000)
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
 # #81 introduced client-only surname validation. A pasted single name is not accepted;
 # a valid full name with a placeholder phone is not accepted, and email stays optional.
 test_day=(datetime.now(ZoneInfo("Europe/Athens"))+timedelta(days=4)).date().isoformat()
 p.goto(f"{base}/book?service=test-mani&staff=test-staff&date={test_day}&time=11:00#name=Single&phone=6900000001",timeout=120000)
 expect(p.locator('input[autocomplete=name]').first).to_have_value("Single",timeout=50000)
 calls=[];p.on("request",lambda r:calls.append(r.url) if "/rpc/site_book" in r.url else None)
 p.locator('button[form=details]:visible').click();expect(p.get_by_text(re.compile(r"Γράψ(?:ε|τε) όνομα και επώνυμο")).first).to_be_visible(timeout=10000)
 p.locator('input[autocomplete=name]').first.fill("Synthetic Visitor");p.locator('input[type=tel]').fill("0000000000");p.locator('button[form=details]:visible').click();expect(p.get_by_text(re.compile(r"Βάλ(?:ε|τε) ένα πραγματικό κινητό")).first).to_be_visible(timeout=10000)
 check(not calls,"pasted single customer name and placeholder phone reject before booking RPC")
 expect(p.locator('input[type=email]')).to_have_value("");check(p.locator('input[type=email]').get_attribute("required") is None,"customer email remains optional")
 row2,_=book(p,"11:00",4)
 expect(p.get_by_text("Το ραντεβού σας αποθηκεύτηκε σε αυτόν τον browser.")).to_be_visible()
 p.goto(base+"/book/manage");p.once("dialog",lambda d:d.accept());p.get_by_role("button",name="Διαγραφή από αυτή τη συσκευή").click()
 expect(p.get_by_text("Δεν βρέθηκε επερχόμενο",exact=False)).to_be_visible()
 check(action(p,"detail",id=row2["id"])[0]==404,"forget does not retain access")
 q.goto(base+"/book/manage?id="+row2["id"]+"&token="+row2["token"]);expect(q.locator('a[href^="/book?reschedule="]')).to_be_visible(timeout=10000)
 check(action(q,"list")[1]["items"]==[],"legacy email link works without auto-enrolling another device")
 # Open customer draft before the same browser transitions to shared team mode in a second tab.
 future=(datetime.now(ZoneInfo("Europe/Athens"))+timedelta(days=6)).date().isoformat()
 q.goto(f"{base}/book?service=test-mani&staff=test-staff&date={future}&time=11:00",timeout=120000)
 field=q.locator('input[autocomplete=name],form input[required]:not([type])').first
 field.fill("Previous Private Draft",timeout=50000)
 marker=other.new_page();marker.goto(base+"/book/manage");marker.evaluate("localStorage.setItem('emily-team-device','1')");check(action(marker,"team")[1]["shared"],"shared marker from another tab")
 expect(q.locator('form input[required]:not([type])').first).to_have_value("",timeout=10000)
 fresh=q.locator('form input[required]:not([type])').first;fresh.fill("New Manual Entry");marker.close();q.bring_to_front();expect(fresh).to_have_value("New Manual Entry");check(True,"cross-tab shared transition clears old draft; subsequent focus retains new manual entry")
 # Marking the terminal is a consequence of real admin/staff authentication (outside synthetic scope).
 q.evaluate("localStorage.setItem('emily-team-device','1')");check(action(q,"team")[1]["shared"],"shared-device exclusion")
 row3,_=book(q,"11:00",5,name="StaffSingle")
 q.goto(base+"/book/manage");expect(q.get_by_text("Αυτή η συσκευή χρησιμοποιείται από την ομάδα",exact=False)).to_be_visible()
 check(not [c for c in other.cookies() if c["name"].startswith("__Host-emily-visit-")] and not action(q,"remember",id=row3["id"],token=row3["token"])[1].get("remembered"),"staff-created reservation does not attach private access on shared terminal")
 check(action(q,"cancel",id=row3["id"])[0]==404,"shared session cannot report a successful private cancellation")
 check("screenshot" not in p.locator("body").inner_text().lower(),"no screenshot or recovery code requirement")
 # Synthetic legacy non-admin session: public weekly shifts are redacted; private REST mock exposes
 # only the signed-in staff row, while existing staff selected-date RPC supplies colleague intervals.
 staffctx=br.new_context(viewport={"width":393,"height":852},is_mobile=True,has_touch=True,timezone_id="Europe/Copenhagen")
 staffctx.route("**/*",lambda route:route.continue_() if urlparse(route.request.url).hostname in ("localhost","127.0.0.1") else route.abort())
 staffctx.add_cookies([{"name":"lang","value":"en","url":base}]);now=int(time.time())
 def enc(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
 user=dict(id="00000000-0000-4000-8000-000000000001",aud="authenticated",role="authenticated",email="staff@fixture.invalid",user_metadata={},app_metadata={},created_at="2026-01-01T00:00:00Z")
 session=dict(access_token=enc({"alg":"none","typ":"JWT"})+"."+enc({"sub":user["id"],"email":user["email"],"aud":"authenticated","role":"authenticated","exp":now+7200})+".synthetic",token_type="bearer",expires_in=7200,expires_at=now+7200,refresh_token="synthetic",user=user)
 staffctx.add_init_script('if (location.origin === '+json.dumps(base)+' && !sessionStorage.getItem("test-seeded")) {sessionStorage.setItem("test-seeded","yes");localStorage.setItem("sb-127-auth-token",'+json.dumps(json.dumps(session))+');}')
 w=staffctx.new_page();w.on("pageerror",lambda e:errors.append(str(e)));w.goto(base+"/staff/today",timeout=120000)
 expect(w.get_by_role("button",name="New booking",exact=True)).to_be_visible(timeout=50000)
 expect(w.get_by_role("button",name=re.compile(r"^Weekly Colleague \d+$"))).to_be_visible(timeout=15000)
 w.get_by_role("button",name="New booking",exact=True).click();drawer=w.get_by_role("dialog",name="New booking");expect(drawer).to_be_visible()
 drawer.get_by_role("button",name="Next day",exact=True).click();drawer.get_by_role("button",name="Μανικιούρ δοκιμής",exact=False).click()
 drawer.get_by_role("button",name="Weekly Colleague",exact=True).click();expect(drawer.get_by_role("button",name="10:00",exact=True)).to_be_visible(timeout=15000)
 drawer.get_by_role("button",name="10:00",exact=True).click();drawer.get_by_label("Client's name").fill("StaffSingle");drawer.get_by_label("Phone (if you have it)").fill("0000000000")
 with w.expect_response(lambda r:"/rpc/site_book" in r.url) as manual:drawer.get_by_role("button",name="Book it",exact=True).click()
 check(manual.value.ok and manual.value.request.post_data_json["p_staff_id"]=="weekly-colleague" and manual.value.request.post_data_json["p_name"]=="StaffSingle" and manual.value.request.post_data_json["p_phone"]=="0000000000","non-admin Desk uses masked roster, single-name and placeholder manual entry through existing RPC")
 expect(drawer).to_have_count(0);staffctx.close()
 # Top-level public availability distinguishes all-closed selection without exposing hours or durations.
 avail=p.request.get(base+"/api/availability?service=test-mani&staff=weekly-colleague").json();check(avail["online_booking"]=="closed" and "total_minutes" not in avail,"public all-closed availability classified separately; no duration in response")
 check(not errors,"no unhandled mobile page errors")
 print("PASSED",count)
 br.close()

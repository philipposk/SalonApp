"""Actual mobile /book and /book/manage; fictional loopback REST, no providers."""
import os,datetime,json
from urllib.request import urlopen
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright,expect
APP='http://127.0.0.1:48374';API='http://127.0.0.1:48373';day=(datetime.datetime.now(ZoneInfo('Europe/Athens')).date()+datetime.timedelta(days=2)).isoformat()
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('EMILY_CHROMIUM','/usr/bin/chromium'), args=['--no-sandbox'])
 for lang,artist,flex in [('en','any',True),('el','any',True),('en','artist',False),('en','any',False)]:
  if lang=='en' and artist=='any' and not flex: urlopen(API+'/disable').read()
  if artist=='artist':
   from urllib.parse import quote
   at=datetime.datetime.combine(datetime.date.fromisoformat(day),datetime.time(12),tzinfo=ZoneInfo('Europe/Athens')).isoformat()
   urlopen(API+'/named-block?at='+quote(at,safe='')).read()
  ctx=br.new_context(viewport={'width':393,'height':852},timezone_id='Europe/Copenhagen')
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith((APP+'/',API+'/','data:','blob:')) else r.abort())
  ctx.add_cookies([dict(name='lang',value=lang,url=APP)]);p=ctx.new_page()
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(APP+f'/book?service=nail&staff={artist}&date={day}&time=12:00',wait_until='domcontentloaded',timeout=90000)
  try:
   form=p.locator('#details')
   if artist=='artist':
    # Date authority deep-link legitimately advances to details as soon as the server returns the
    # otherwise occupied noon slot. Wait for form and verify explicit named reader + exact write.
    expect(form).to_be_visible(timeout=30000)
    calls=json.load(urlopen(API+'/calls'))
    assert any(c['n']=='site_priority_date_available_starts_v2' and c['b']['p_artist']=='artist' for c in calls),calls
   expect(form).to_be_visible(timeout=30000)
   optin=form.get_by_role('checkbox');text='η τεχνίτρια μπορεί να αλλάξει' if lang=='el' else 'my technician may change'
   if artist=='any' and not (lang=='en' and not flex):
    expect(optin).to_be_visible();expect(optin).not_to_be_checked()
    if flex:
     assert optin.get_attribute('required') is not None
     optin.check()
   else: expect(optin).to_have_count(0)
   form.locator('input[name=name]').fill('Synthetic Person');form.locator('input[name=phone]').fill('6913000000')
   p.locator('button[form=details]:visible').click()
   p.wait_for_url('**/book?*');expect(p.locator('h1').filter(has_text="Το ραντεβού κλείστηκε!" if lang=='el' else "You're booked!")).to_be_visible(timeout=12000)
   # Validate both the screen and calendar payload, not just the request body.
   from urllib.parse import unquote_plus
   calendar=unquote_plus(p.locator('a[href^="/api/ics?"]').get_attribute('href'))
   if flex:
    assert 'Fixture Artist' not in p.locator('main').inner_text() if p.locator('main').count() else 'Fixture Artist' not in p.locator('body').inner_text()
    assert 'Fixture Artist' not in calendar
   else: assert 'Fixture Artist' in calendar
   calls=json.load(urlopen(API+'/calls'));last=calls[-1]
   assert last['n']==('site_book_priority' if flex else ('site_book_priority' if artist=='artist' else 'site_book')),last
   if artist=='artist':
    assert last['b']['p_staff_id']=='artist' and last['b']['p_choice']=='named',last
    assert datetime.datetime.fromisoformat(last['b']['p_starts_at'].replace('Z','+00:00')).astimezone(ZoneInfo('Europe/Athens')).strftime('%H:%M')=='12:00',last
   if flex:assert last['b']['p_staff_id'] is None and last['b']['p_choice']=='flexible',last
   p.goto(APP+'/book/manage?id=fixture&token=fixture-token',wait_until='domcontentloaded')
   if flex:
    expect(p.get_by_text('Χωρίς προτίμηση τεχνίτριας' if lang=='el' else 'Any qualified technician',exact=False)).to_be_visible()
   assert not errors,errors
   print('PASS',lang,artist,'flexible' if flex else 'fixed')
  except:
   print(p.locator('body').inner_text()[:2500],errors,flush=True);raise
  finally:ctx.close()
 # Both affected employees see the real Admin notification component independently.
 import base64,time
 enc=lambda v:base64.urlsafe_b64encode(json.dumps(v).encode()).decode().rstrip('=')
 for lang,actor,direction in [('en','artist','An appointment was reassigned to a colleague.'),('el','other','Νέο ραντεβού ανατέθηκε σε εσένα.')]:
  ctx=br.new_context(viewport={'width':393,'height':852},timezone_id='Europe/Copenhagen')
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith((APP+'/',API+'/','data:','blob:')) else r.abort())
  ctx.add_cookies([dict(name='lang',value=lang,url=APP)])
  now=int(time.time());u=dict(id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',aud='authenticated',role='authenticated',email=actor+'@fixture.invalid',user_metadata={},app_metadata={},created_at='2026-01-01T00:00:00Z')
  t=enc({'alg':'none','typ':'JWT'})+'.'+enc({'sub':u['id'],'email':u['email'],'aud':'authenticated','role':'authenticated','exp':now+7200})+'.synthetic'
  ctx.add_init_script('if (location.origin === "'+APP+'") localStorage.setItem("sb-127-auth-token",'+json.dumps(json.dumps(dict(access_token=t,token_type='bearer',expires_in=7200,expires_at=now+7200,refresh_token='synthetic',user=u)))+')')
  p=ctx.new_page();p.goto(APP+'/admin',wait_until='domcontentloaded',timeout=90000)
  try:
   expect(p.get_by_text(direction,exact=False)).to_be_visible(timeout=20000)
   p.get_by_role('button',name='Mark seen' if lang=='en' else 'Το είδα',exact=True).click()
   expect(p.get_by_text(direction,exact=False)).to_have_count(0)
   p.reload(wait_until='domcontentloaded')
   expect(p.get_by_text('Fixture Artist' if actor=='artist' else 'Fixture Other',exact=True).first).to_be_visible(timeout=20000)
   expect(p.get_by_text(direction,exact=False)).to_have_count(0)
   print('PASS notice/ack/reload',lang,actor)
  except:
   print(p.locator('body').inner_text()[:2500],flush=True);raise
  finally:ctx.close()
 br.close()

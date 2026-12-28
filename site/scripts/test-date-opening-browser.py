"""Loopback-only fixture. Run alongside local Next at :3658, dummy Supabase :3983."""
import datetime as dt,json,os,sys,threading
from urllib.parse import urlparse
from zoneinfo import ZoneInfo
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
origin=sys.argv[1]
assert urlparse(origin).hostname in ['localhost','127.0.0.1']
tz=ZoneInfo('Europe/Athens');today=dt.datetime.now(tz).date();wanted=dt.date(2027,1,13);wanted=wanted if today<wanted<today+dt.timedelta(days=50) else today+dt.timedelta(days=12)
other=wanted+dt.timedelta(days=7)
def st(d,minute):return dt.datetime.combine(d,dt.time(minute//60,minute%60),tz).isoformat()
staff=dict(id='fixture',slug='fixture',name='Fixture Artist',title='Artist',bio='',specialties=[],service_ids=['fixture-service'],photo_url=None,gallery=[],instagram=None,hours=[None]*7,sort=1,social_links={})
service=dict(id='fixture-service',name='Fixture 60',name_en='Fixture 60',duration=60,price=20,category='Hands',description='',active=True,sort=1)
settings=dict(hours=[dict(open='09:00',close='21:00')]*7,booking_window_days=45,slot_step_minutes=15,simple=True,verify_email=False,fully_booked=False)
calls=[]
class H(BaseHTTPRequestHandler):
 def log_message(self,*x):pass
 def reply(self,obj,status=200):
  b=json.dumps(obj).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(b)));self.send_header('Access-Control-Allow-Origin','*');self.send_header('Access-Control-Allow-Headers','*');self.send_header('Access-Control-Allow-Methods','GET,POST,OPTIONS');self.end_headers();self.wfile.write(b)
 def do_OPTIONS(self):self.reply(None)
 def do_GET(self):
  name=urlparse(self.path).path.split('/')[-1];self.reply({'site_settings':[{'data':settings}],'site_services':[service],'site_staff_public':[staff]}.get(name,[]))
 def do_POST(self):
  name=urlparse(self.path).path.split('/')[-1];args=json.loads(self.rfile.read(int(self.headers['Content-Length'])) or '{}');calls.append(name)
  if name in ('site_date_available_starts','site_date_available_starts_v2'):
   first=dt.date.fromisoformat(args['p_from'])
   self.reply([{'day':str(day),**({'status':'free' if day==wanted else 'closed'} if name.endswith('_v2') else {}),'starts_at':[st(day,m) for m in range(540,1201,15)] if day==wanted else []} for day in [first+dt.timedelta(days=n) for n in range(args['p_days'])]])
  elif name=='site_book':
   stamp=dt.datetime.fromisoformat(args['p_starts_at'].replace('Z','+00:00')).astimezone(tz);assert stamp.date()==wanted and stamp.hour==20;self.reply([dict(id='mock',staff_id='fixture',staff_name='Fixture Artist',starts_at=stamp.isoformat(),ends_at=(stamp+dt.timedelta(hours=1)).isoformat(),token='fictional')])
  elif name=='site_busy':self.reply({'message':'raw legacy read forbidden'},403)
  else:self.reply([])
srv=ThreadingHTTPServer(('127.0.0.1',3983),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox']);c=b.new_context(viewport={'width':393,'height':852},reduced_motion='reduce')
  c.route('**/*',lambda route:route.continue_() if urlparse(route.request.url).hostname in ('127.0.0.1','localhost') else route.abort());c.add_cookies([{'name':'lang','value':'en','url':origin}]);p=c.new_page();p.set_default_timeout(12000)
  q='/api/availability?service=fixture-service&staff=fixture&date='
  for d in [wanted,other]:
   r=c.request.get(origin+q+str(d),timeout=120000);assert r.status==200;r=r.json();assert len(r['requested']['free_times'])==(45 if d==wanted else 0);assert r['requested']['day_status']==('free' if d==wanted else 'closed');assert 'total_minutes' not in r and 'minutes' not in json.dumps(r)
  assert 'site_busy' not in calls
  r=p.goto(origin+'/book?staff=fixture&service=fixture-service&date='+str(wanted),timeout=120000);assert r.status==200
  expect(p.get_by_role('button',name='20:00',exact=True)).to_be_visible();assert p.get_by_role('button',name='20:15',exact=True).count()==0;assert p.get_by_role('button',name='Closed',exact=False).count()>0
  p.get_by_role('button',name='20:00',exact=True).click();p.get_by_role('button',name='Continue',exact=True).filter(visible=True).last.click()
  p.locator('input[name=name]').fill('Fixture Client');p.locator('input[name=phone]').fill('210 7654 321');p.locator('button[type=submit]:visible').last.click();expect(p.get_by_role('link',name='Google Calendar')).to_be_visible()
  assert 'site_book' in calls and 'site_busy' not in calls
  print('PASS public API selected and next Wednesday; 45 starts Jan13 only; mobile form selected 20:00, no 20:15, synthetic confirmation; weekly staff data seven null; no raw legacy busy read')
  b.close()
finally:srv.shutdown()

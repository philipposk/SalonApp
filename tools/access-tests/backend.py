"""Local-only synthetic RPC boundary. Does not read credentials or call outside providers."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import datetime as dt,json,uuid,secrets
from zoneinfo import ZoneInfo
from urllib.parse import urlparse
at=ZoneInfo("Europe/Athens")
db={}
public=[{"id":"test-staff","name":"Δοκιμή","slug":"test","gallery":[],"specialties":[],"bio":"","photo_url":None,"title":"Test technician","service_ids":["test-mani"],"sort":1,"hours":[None]*7,"active":True}, {"id":"weekly-colleague","name":"Weekly Colleague","slug":"weekly-colleague","gallery":[],"specialties":[],"bio":"","photo_url":None,"title":"Technician","service_ids":["test-mani"],"sort":2,"hours":[None]*7,"active":True}]
class Mock(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def send(self,value,status=200):
  self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Access-Control-Allow-Origin","*");self.send_header("Access-Control-Allow-Headers","*");self.send_header("Access-Control-Allow-Methods","*");self.end_headers();self.wfile.write(json.dumps(value).encode())
 def do_OPTIONS(self):self.send({})
 def do_GET(self):
  p=urlparse(self.path).path.split("/")[-1]
  if p=="site_settings":self.send({"data":{"booking_window_days":28,"email":"desk@example.test","phone":"+30 210 000 0000","simple":True}})
  elif p=="site_services":self.send([{"id":"test-mani","name":"Μανικιούρ δοκιμής","name_en":"Test manicure","description":"","category":"Manicure","price":20,"duration":30,"sort":1,"active":True}])
  elif p=="site_staff_public":self.send(public)
  elif p=="site_staff":self.send([{**public[0],"email":"staff@fixture.invalid","is_admin":False,"listed":True,"hours":[{"open":"09:00","close":"17:00"}]*7}])
  else:self.send([])
 def do_POST(self):
  b=json.loads(self.rfile.read(int(self.headers.get("content-length",0))) or b"{}");p=urlparse(self.path).path.split("/")[-1]
  if p in ["site_book","site_reschedule"]:
   if p=="site_reschedule":
    old=db.get(b.get("p_id"));t=b.get("p_token")
    if not old or old["token"]!=t or old["status"]!="confirmed":return self.send({"message":"not_found"},400)
    if b["p_starts_at"].startswith("2000"):return self.send({"message":"past"},400)
    old["status"]="cancelled"
   i=str(uuid.uuid4());s=dt.datetime.fromisoformat(b["p_starts_at"].replace("Z","+00:00"));r={"id":i,"token":secrets.token_hex(16),"starts_at":s.isoformat(),"ends_at":(s+dt.timedelta(minutes=30)).isoformat(),"status":"confirmed","staff_id":b.get("p_staff_id") or "test-staff","staff_name":"Weekly Colleague" if b.get("p_staff_id")=="weekly-colleague" else "Δοκιμή","service_ids":["test-mani"],"services":"Μανικιούρ δοκιμής","customer_phone":"0000000000"};db[i]=r;return self.send([{k:r[k] for k in ["id","token","starts_at","ends_at","staff_id","staff_name"]}])
  if p in ["site_customer_visit","site_lookup_full","site_cancel"]:
   r=db.get(b.get("p_id"));ok=r and r["token"]==b.get("p_token")
   if p=="site_cancel":
    if ok:r["status"]="cancelled"
    return self.send(None)
   return self.send([r] if ok and (p=="site_lookup_full" or r["status"]=="confirmed" and dt.datetime.fromisoformat(r["starts_at"])>dt.datetime.now(dt.timezone.utc)) else [])
  if p=="site_desk_date_hours":return self.send([{"staff_id":s["id"],"hours":{"open":"09:00","close":"17:00"}} for s in public])
  if p in ("site_date_available_starts","site_date_available_starts_v2"):
   d=dt.date.fromisoformat(b["p_from"]);rows=[]
   for n in range(b["p_days"]):
    f=d+dt.timedelta(days=n);s=dt.datetime.combine(f,dt.time(11),at)
    closed=b.get("p_artist")=="weekly-colleague"
    starts=[] if closed else [(s+dt.timedelta(minutes=x)).isoformat() for x in (0,30) if s+dt.timedelta(minutes=x)>=dt.datetime.now(at)+dt.timedelta(minutes=30)]
    rows.append({"day":f.isoformat(),**({"status":"closed" if closed else "free" if starts else "unavailable"} if p.endswith("_v2") else {}),"starts_at":starts})
   return self.send(rows)
  return self.send([])
ThreadingHTTPServer(("127.0.0.1",45221),Mock).serve_forever()

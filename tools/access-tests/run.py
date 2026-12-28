"""Run in one network namespace. Loopback-only synthetic origin and synthetic public key."""
from pathlib import Path
import subprocess as sp,os,time,urllib.request,signal,ssl
root=Path(__file__).resolve().parents[2];os.chdir(root)
env={**os.environ,"NEXT_TELEMETRY_DISABLED":"1","NEXT_PUBLIC_SUPABASE_URL":"http://127.0.0.1:45221","NEXT_PUBLIC_SUPABASE_ANON_KEY":"synthetic-local-test"}
tls=bool(env.get("EMILY_TEST_TLS_CERT") and env.get("EMILY_TEST_TLS_KEY"))
origin="https://localhost:45222" if tls else "http://localhost:45222"
env["EMILY_LOCAL_TEST_ORIGIN"]=origin
if tls:env["NODE_EXTRA_CA_CERTS"]=env["EMILY_TEST_TLS_CERT"]
def server(cmd,wd):return sp.Popen(cmd,cwd=wd,start_new_session=True,env=env,stdout=log,stderr=log)
with open("/tmp/em-access-test-server.log","w") as log:
 ps=[]
 try:
  ps+=[server(["python3","tools/access-tests/backend.py"],root),server(["./node_modules/.bin/next","dev","-H","127.0.0.1","-p","45222"]+(["--experimental-https","--experimental-https-key",env["EMILY_TEST_TLS_KEY"],"--experimental-https-cert",env["EMILY_TEST_TLS_CERT"]] if tls else []),root/"site")]
  for n in range(50):
   try:
    # Invalid request intentionally verifies readiness without producing private calendar data.
    urllib.request.urlopen(origin+"/api/ics",timeout=8,context=ssl.create_default_context(cafile=env["EMILY_TEST_TLS_CERT"]) if tls else None)
   except urllib.error.HTTPError as ex:
    if ex.code==400:break
   except OSError:pass
   time.sleep(.6)
  else:raise RuntimeError("local server not ready")
  sp.run(["node","tools/access-tests/db-calendar.cjs"],cwd=root,env=env,check=True)
  sp.run(["python3","tools/access-tests/mobile.py"],cwd=root,env=env,check=True)
 finally:
  for p in ps:
   if p.poll() is None:os.killpg(p.pid,signal.SIGTERM)

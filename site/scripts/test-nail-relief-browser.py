"""Actual WebGL/ONNX nail effects, local public photo and synthetic camera; no API."""
from io import BytesIO
from pathlib import Path
import base64, json, os, sys
from urllib.parse import urlparse
from PIL import Image,ImageChops
from playwright.sync_api import expect, sync_playwright

origin=sys.argv[1]
assert urlparse(origin).hostname in ("127.0.0.1","localhost")
photo=Image.open(Path(__file__).resolve().parents[1]/"public/studio-nails-before-after.webp").convert("RGB")
img=photo.crop((0,0,photo.width//2,photo.height))
buf=BytesIO();img.save(buf,"PNG");PNG=buf.getvalue()
encoded="data:image/png;base64,"+base64.b64encode(PNG).decode()
def read(u):
    return Image.open(BytesIO(base64.b64decode(u.split(",")[1]))).convert("RGB")
def changed(a,b):
    if a.size!=b.size:return 0
    return sum(max(rgb)>7 for rgb in ImageChops.difference(a,b).getdata())
def snap(canvas):
    return canvas.evaluate("(el)=>el.toDataURL('image/png')")
def delta_center(a,b):
    if a.size!=b.size:return 0
    gray=ImageChops.difference(a,b).convert("L")
    px=gray.load()
    visible=[(x,y) for y in range(gray.height) for x in range(gray.width) if px[x,y]>8]
    return (len(visible),sum(x for x,y in visible)/len(visible),sum(y for x,y in visible)/len(visible)) if visible else (0,0,0)
charm_ids=["gems","pearls","drops","bows","raised-flower","lilac-flower","shell"]
def choose(panel,id):
    b=panel.locator('[data-id="'+id+'"][aria-pressed]').last
    expect(b).to_be_visible(timeout=20000)
    assert b.locator("svg").count()==1 and b.inner_text().strip()=="" and b.get_attribute("aria-label")
    b.click();expect(b).to_have_attribute("aria-pressed","true")

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"])
    ctx=browser.new_context(viewport={"width":393,"height":852},accept_downloads=True)
    ctx.add_cookies([{"name":"lang","value":"en","url":origin}])
    sent=[]
    def intercept(route):
        req=route.request;u=urlparse(req.url)
        if u.scheme in ("blob","data"):return route.continue_()
        if u.netloc!=urlparse(origin).netloc or req.method!="GET":
            if u.netloc=="odml.pa.googleapis.com" and u.path=="/v1/log" and req.method=="POST":
                assert req.headers.get("content-type","").startswith("application/x-protobuf")
                print("blocked the existing MediaPipe SDK telemetry request",flush=True)
            else: sent.append((req.method,u.netloc,u.path))
            return route.abort()
        return route.continue_()
    ctx.route("**/*",intercept)
    p=ctx.new_page()
    p.add_init_script("""(() => {
      const photo=new Image();photo.src=%s;
      if(!navigator.mediaDevices)return;
      navigator.mediaDevices.getUserMedia=async()=>{
       await photo.decode();
       const canvas=document.createElement('canvas');canvas.width=640;canvas.height=640;
       const ctx=canvas.getContext('2d');const stream=canvas.captureStream(12);
       window.testNailStream=stream;window.nailVideoMotion=0;
       const t=setInterval(()=>{
        const shift=window.nailVideoMotion;
        ctx.fillStyle="#aaa39e";ctx.fillRect(0,0,640,640);ctx.drawImage(photo,shift,0,640,640);
       },75);
       stream.getTracks().forEach(tr=>{const stop=tr.stop.bind(tr);tr.stop=()=>{clearInterval(t);stop();};});
       return stream;
      };
    })()"""%json.dumps(encoded))
    p.goto(origin+"/try-on?for=nails",wait_until="networkidle",timeout=90000)
    panel=p.locator("#try-on-panel-nails")
    canvas=panel.locator("canvas[data-nails]")
    panel.locator("input[type=file]").set_input_files({"name":"example-hand.png","mimeType":"image/png","buffer":PNG})
    expect(canvas).to_be_visible(timeout=40000)
    expect(panel.get_by_role("button",name="Before",exact=True)).to_be_visible(timeout=40000)
    shade=os.environ.get("NAIL_RELIEF_SHADE","classic-red")
    if shade!="classic-red":panel.locator('[data-id="'+shade+'"]').click()
    p.get_by_role("tab",name="3D extras",exact=True).click()
    p.wait_for_timeout(4500)
    base=snap(canvas)
    frames=[read(base)]
    for charm in charm_ids:
        choose(panel,charm)
        p.wait_for_function("(old)=>document.querySelector('#try-on-panel-nails canvas[data-nails]').toDataURL()!==old",arg=base,timeout=12000)
        frame=read(snap(canvas));d=changed(frames[0],frame)
        assert d>45,(charm,d)
        if charm in charm_ids[-4:]:assert changed(frames[-1],frame)>35
        frames.append(frame)
        print(charm,"photo pixels changed",d,flush=True)
    panel.get_by_role("button",name="Before",exact=True).click()
    p.wait_for_function("(old)=>document.querySelector('#try-on-panel-nails canvas[data-nails]').toDataURL()!==old",arg=base,timeout=12000)
    panel.get_by_role("button",name="After",exact=True).click()
    assert ".shell." in panel.locator('a[href^="/book?"]').get_attribute("href")
    output=os.environ.get("NAIL_RELIEF_OUT")
    if output:
        out=Path(output);out.mkdir(parents=True,exist_ok=True)
        for id, frame in zip(["baseline"]+charm_ids,frames):
            frame.save(out/(id+".png"))
    if os.environ.get("NAIL_RELIEF_STILL_ONLY"):
        assert not [x for x in sent if x[0]!="GET" or "mediapipe" in x[2] or "try-on" in x[2]],sent
        browser.close()
        sys.exit(0)
    panel.get_by_role("button",name="Close camera or photo",exact=True).click()
    choose(panel,"none")
    panel.get_by_role("button",name="Start camera",exact=True).click()
    expect(canvas).to_be_visible(timeout=45000)
    expect(panel.get_by_role("button",name="Take a picture",exact=True)).to_be_visible(timeout=45000)
    p.wait_for_timeout(6500)
    live_before=read(snap(canvas))
    choose(panel,"bows")
    p.wait_for_timeout(1100)
    live_after=read(snap(canvas)); n=changed(live_before,live_after)
    assert n>45,n
    p.evaluate("window.nailVideoMotion=34")
    p.wait_for_timeout(1400)
    choose(panel,"none")
    p.wait_for_timeout(650)
    shifted_before=read(snap(canvas))
    choose(panel,"bows")
    p.wait_for_timeout(900)
    shifted_after=read(snap(canvas))
    initial_anchor=delta_center(live_before,live_after)
    moved_anchor=delta_center(shifted_before,shifted_after)
    assert min(initial_anchor[0],moved_anchor[0])>100,(initial_anchor,moved_anchor)
    slide=moved_anchor[1]-initial_anchor[1]
    # The camera path mirrors the synthetic hand; cover fit uses the larger scale.
    expected=-34*max(live_after.size)/640
    assert slide<0 and abs(slide-expected)<max(10,abs(expected)*.48),(slide,expected,initial_anchor,moved_anchor)
    assert abs(moved_anchor[2]-initial_anchor[2])<19,(initial_anchor,moved_anchor)
    print("live bow centroid moved",round(slide,1),"pixels vs",round(expected,1),"from source translation",flush=True)
    panel.get_by_role("button",name="Take a picture",exact=True).click()
    expect(panel.get_by_role("button",name="Back to camera",exact=True)).to_be_visible(timeout=12000)
    assert p.evaluate("window.testNailStream.getVideoTracks()[0].readyState")=="ended"
    # No photo/model inference endpoint was even attempted. Recording the outbound
    # list also prevents a bad client origin from silently passing while blocked.
    not_assets=[x for x in sent if not x[2].startswith('/fonts/') and 'analytics' not in x[2]]
    assert not [x for x in not_assets if x[0]!="GET" or "mediapipe" in x[2] or "try-on" in x[2]],not_assets
    print("live change:",n,"pixels with local stream; source movement and close verified; zero paid calls.",flush=True)
    if output:
        live_after.save(out/"live-bows.png")
        shifted_after.save(out/"live-bows-moved.png")
    browser.close()

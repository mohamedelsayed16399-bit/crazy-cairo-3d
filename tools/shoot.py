import sys, json, threading, http.server, functools, os
from playwright.sync_api import sync_playwright
root=os.environ.get("CC_ROOT",os.path.expanduser("~/workspace/games-visual-upgrade/crazy-cairo-3d"))
out=os.path.expanduser("~/workspace/games-visual-upgrade/crazy-cairo-3d/screenshots")
prefix=sys.argv[1] if len(sys.argv)>1 else "before"
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
handler=functools.partial(H,directory=root)
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),handler); port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/home/hatch/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome",
        args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox","--autoplay-policy=no-user-gesture-required","--disable-dev-shm-usage","--mute-audio","--use-gl=angle"])
    pg=b.new_page(viewport={"width":390,"height":844},device_scale_factor=1,is_mobile=True,has_touch=True,
        user_agent="Mozilla/5.0 (Linux; Android 14; SM-A165F) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36")
    pg.on("console",lambda m: errs.append(f"{m.type}: {m.text}") if m.type=="error" else None)
    pg.on("response",lambda r: errs.append(f"http{r.status}: {r.url}") if r.status>=400 else None)
    pg.on("pageerror",lambda e: errs.append(f"pageerror: {e}"))
    pg.on("requestfailed",lambda r: errs.append(f"reqfail: {r.url}"))
    pg.goto(f"http://127.0.0.1:{port}/index.html?seed=20261219&propq=0.55&kd=80&kd2=52&dpr=1",wait_until="commit",timeout=60000)
    pg.wait_for_function("window.__worldAt>0",timeout=240000)
    pg.wait_for_timeout(2500)
    pg.screenshot(path=f"{out}/{prefix}-menu.png",timeout=240000)
    print("debug menu", pg.evaluate("(()=>{try{return __CC.debug()}catch(e){return 'debug-err '+e.message}})()"))
    pg.evaluate("document.getElementById('btn-start').click()")
    pg.wait_for_timeout(800)
    # drive forward via warp (deterministic-ish), then stage passenger ahead
    pg.evaluate("__CC.warp(240,{t:1})")
    pg.wait_for_timeout(1200)
    pg.screenshot(path=f"{out}/{prefix}-game.png",timeout=240000)
    print("debug game", pg.evaluate("(()=>{try{return __CC.debug()}catch(e){return 'debug-err '+e.message}})()"))
    # closeup: freeze in pause, place camera low beside taxi, passenger + traffic staged ahead
    pg.evaluate("""()=>{const S=__CC.S,c=__CC.cam,car=S.car;
      const fx=Math.sin(car.yaw),fz=Math.cos(car.yaw),rx=Math.cos(car.yaw),rz=-Math.sin(car.yaw);
      S.pass={hx:car.x+rx*2.7+fx*1.8,hz:car.z+rz*2.7+fz*1.8,x:car.x+rx*2.7+fx*1.8,z:car.z+rz*2.7+fz*1.8,v:1,ph:1.2,st:'wait',t:0};
      const t=__CC.traffic.cars[0]; if(t){t.x=car.x+fx*13-rx*3.4;t.z=car.z+fz*13-rz*3.4;t.yaw=car.yaw;t.speed=0;}
      const t2=__CC.traffic.cars[1]; if(t2){t2.x=car.x+fx*22+rx*3.4;t2.z=car.z+fz*22+rz*3.4;t2.yaw=car.yaw+Math.PI;t2.speed=0;}
      S.mode='pause';
      c.x=car.x+rx*4.6-fx*3.4; c.z=car.z+rz*4.6-fz*3.4; c.y=2.1;
      c.lx=car.x+fx*2.0; c.lz=car.z+fz*2.0; c.ly=0.8;
    }""")
    pg.wait_for_timeout(900)
    pg.screenshot(path=f"{out}/{prefix}-closeup.png",timeout=240000)
    # street view: camera behind/above looking down street with traffic
    pg.evaluate("""()=>{const S=__CC.S,c=__CC.cam,car=S.car;S.mode='pause';
      const fx=Math.sin(car.yaw),fz=Math.cos(car.yaw);
      c.x=car.x-fx*11; c.z=car.z-fz*11; c.y=6.5; c.lx=car.x+fx*18; c.lz=car.z+fz*18; c.ly=1.2;}""")
    pg.wait_for_timeout(900)
    pg.screenshot(path=f"{out}/{prefix}-street.png",timeout=240000)
    b.close()
srv.shutdown()
print("ERRORS",json.dumps(errs,ensure_ascii=False))

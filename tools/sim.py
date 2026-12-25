import json, threading, http.server, functools, os, sys
from playwright.sync_api import sync_playwright
root=os.path.expanduser("~/workspace/games-visual-upgrade/crazy-cairo-3d")
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(H,directory=root));port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
errs=[];out={}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/home/hatch/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome",
      args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox","--disable-dev-shm-usage","--mute-audio"])
    pg=b.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,
      user_agent="Mozilla/5.0 (Linux; Android 14; SM-A165F) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36")
    pg.on("console",lambda m: errs.append(f"{m.type}: {m.text}") if m.type=="error" else None)
    pg.on("response",lambda r: errs.append(f"http{r.status}: {r.url}") if r.status>=400 else None)
    pg.on("pageerror",lambda e: errs.append(f"pageerror: {e}"))
    pg.on("requestfailed",lambda r: errs.append(f"reqfail: {r.url}"))
    pg.goto(f"http://127.0.0.1:{port}/index.html?seed=20261219&propq=0.55&kd=80&kd2=52&dpr=1",wait_until="commit",timeout=60000)
    pg.wait_for_function("window.__worldAt>0",timeout=300000)
    out["debug_boot"]=pg.evaluate("__CC.debug()")
    out["buttons"]=pg.evaluate("CC.buttons()")
    pg.evaluate("localStorage.setItem('cc_best','777')")
    pg.evaluate("document.getElementById('btn-start').click()")
    pg.wait_for_timeout(600)
    # human-ish drive: throttle with steering corrections, braking pulses
    out["drive"]=pg.evaluate("""()=>{const S=__CC.S;let maxSp=0,minHp=1e9;
      for(let i=0;i<40;i++){const steer=Math.sin(i*0.55)*0.55;
        window.__input={active:true,throttle:i%9===8?0:1,brake:i%9===8?1:0,steer:steer};
        __CC.warp(45);
        maxSp=Math.max(maxSp,Math.abs(S.car.speed));minHp=Math.min(minHp,S.car.hp);
        if(S.mode!=='play')break;}
      window.__input={active:false,throttle:0,brake:0,steer:0};
      return {mode:S.mode,x:Math.round(S.car.x),z:Math.round(S.car.z),maxSp:+maxSp.toFixed(1),
        hp:Math.round(S.car.hp),minHp:Math.round(minHp),money:S.money,trips:S.trips,phase:S.phase,
        pass:!!S.pass,best:S.best,lsBest:localStorage.getItem('cc_best')};}""")
    # garage pause/resume via real buttons if present
    out["pause"]=pg.evaluate("""()=>{const S=__CC.S;const r={mode0:S.mode};
      const pb=document.getElementById('btn-pause'); if(pb){pb.click();r.mode1=S.mode;
      document.getElementById('btn-resume').click();r.mode2=S.mode;} return r;}""")
    out["debug_after"]=pg.evaluate("__CC.debug()")
    print(json.dumps(out,ensure_ascii=False,indent=1),flush=True)
    pg.close()
    # built-in autopilot trip simulation (deterministic seed)
    pg2=b.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    pg2.on("pageerror",lambda e: errs.append(f"sim pageerror: {e}"))
    pg2.on("console",lambda m: errs.append(f"sim {m.type}: {m.text}") if m.type=="error" else None)
    if len(sys.argv)>1 and sys.argv[1]=="drive-only":
        b.close(); srv.shutdown(); print("ERRORS",json.dumps(errs,ensure_ascii=False)); sys.exit(0)
    pg2.goto(f"http://127.0.0.1:{port}/index.html?seed=20261219&sim=3&fast=1&propq=0.3&kd=60&kd2=40&dpr=1&nocells=1&nopeople=1&noshadow=1",wait_until="commit",timeout=60000)
    pg2.wait_for_function("!!window.__SIM",timeout=300000)
    out["autopilot"]=pg2.evaluate("window.__SIM")
    b.close()
srv.shutdown()
print(json.dumps(out,ensure_ascii=False,indent=1))
print("ERRORS",json.dumps(errs,ensure_ascii=False))

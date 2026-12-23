# drives the real page in headless Chromium: play.py script.js out_prefix  (script gets G, returns a value; `await snap("name")` takes a picture)
import os; D='/var/tmp/sg'; os.path.isdir(D+'/pw') and os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH',D+'/pw'); os.makedirs(D+'/t',exist_ok=True); os.environ['TMPDIR']=D+'/t'  # local disk: /tmp is RAM and the home folder is a network mount
import sys, subprocess, json, time; from playwright.sync_api import sync_playwright
R='/home/user/saintgits-fps'
SNAP="()=>{const c=G.R.domElement; let i=document.getElementById('_s'); if(!i){i=new Image(); i.id='_s'; i.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:0'; c.after(i);} i.src=c.toDataURL('image/jpeg',.93); c.style.display='none'; return i.decode();}"
def snap(pg, out): pg.evaluate(SNAP); pg.screenshot(path=out, animations='disabled')
def session(fn, page='public/index.html?dev&hold&sh=2048', w=1280, h=720, port=8124, **kw):
    srv=subprocess.Popen(['python3','-m','http.server',str(port),'--bind','127.0.0.1'],cwd=R,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); logs=[]
    try:
        with sync_playwright() as p:
            b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-dev-shm-usage','--renderer-process-limit=1','--disable-extensions','--autoplay-policy=no-user-gesture-required']); cx=b.new_context(viewport={'width':w,'height':h},**kw); pg=cx.new_page(); pg.set_default_timeout(120000); pg.on('console',lambda m: logs.append(m.type+': '+m.text[:500]) if m.type in('error','warning') else None); pg.on('pageerror',lambda e: logs.append('PAGEERROR '+str(e)[:700]+' '+(e.stack or '')[:600]))
            for _ in range(30):
                try: pg.goto(f'http://127.0.0.1:{port}/{page}'); break
                except Exception: time.sleep(.2)
            t=time.time(); pg.wait_for_function('window.ready||window.err',timeout=300000); e=pg.evaluate('window.err')
            if e: print('LOAD ERROR',e[:1500]); print('\n'.join(logs[:20])); return
            print('loaded in',round(time.time()-t,1),'s'); fn(pg)
            seen=[]; [seen.append(l) for l in logs if l not in seen]
            print('--- console:',len(logs)); [print('  ',l) for l in seen[:14]]; b.close()
    finally: srv.kill()

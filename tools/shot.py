# usage: shot.py out.jpg '{"x":..,"y":..,"z":..,"yaw":..,"pitch":..}' [more pairs]  - renders with headless Chromium
import sys, json, subprocess, os, base64; from playwright.sync_api import sync_playwright
R='/home/user/saintgits-fps'
def run(jobs, page='dev.html', port=8123):
    srv=subprocess.Popen(['python3','-m','http.server',str(port),'--bind','127.0.0.1'],cwd=R,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        with sync_playwright() as p:
            b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']); pg=b.new_page(viewport={'width':1600,'height':1000}); logs=[]; pg.on('console',lambda m: logs.append(m.text) if m.type in('error','warning') else None); pg.on('pageerror',lambda e: logs.append('PAGEERR '+str(e)))
            for _ in range(20):
                try: pg.goto(f'http://127.0.0.1:{port}/{page}'); break
                except Exception: pg.wait_for_timeout(200)
            pg.wait_for_function('window.ready||window.err',timeout=240000); e=pg.evaluate('window.err')
            if e: print('ERR',e); print('\n'.join(logs[:10])); return
            for out,o in jobs:
                i=pg.evaluate('o=>window.shot(o)',o); d=pg.evaluate("()=>document.querySelector('canvas').toDataURL('image/jpeg',.9)"); open(out,'wb').write(base64.b64decode(d.split(',')[1])); print(out,i)
            for l in logs[:8]: print('LOG',l[:400])
            b.close()
    finally: srv.kill()
if __name__=='__main__': a=sys.argv[1:]; run([(a[i],json.loads(a[i+1])) for i in range(0,len(a),2)])

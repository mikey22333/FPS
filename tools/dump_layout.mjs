import * as L from '../src/layout.js'; import fs from 'fs'; import os from 'os'; import path from 'path';
const o={}; for(const k in L) if(typeof L[k]!=='function') o[k]=L[k];
o.GROUND=L.GROUND.map(g=>{ if(g.p==='ellipse'){const p=[];const c=Math.cos(g.a*L.D2R),s=Math.sin(g.a*L.D2R);for(let i=0;i<40;i++){const t=i/40*Math.PI*2,a=g.rx*Math.cos(t),b=g.ry*Math.sin(t);p.push([g.c[0]+a*c-b*s,g.c[1]+a*s+b*c]);}return{...g,p};}return g;});
const R=(F,u0,u1,v0,v1)=>[F.w(u0,v0),F.w(u1,v0),F.w(u1,v1),F.w(u0,v1)];
o.RECT={ABN:R(L.AB,-6.3,5.9,9,34),ABS:R(L.AB,-6.3,5.9,-34,-9),ABPN:R(L.AB,-7.2,5.2,38.6,50),ABPS:R(L.AB,-7.2,5.2,-50,-38.6),PORCH:R(L.AB,10,18.5,-5.2,5.2),
 NBP:R(L.NB,-6.2,6,-7.7,7.7),NBW:R(L.NB,6,45,-5.2,6),NB2:R(L.NB,24,46,12.3,23),NBO:R(L.NB,47.5,56.5,11.5,23),NBPOR:R(L.NB,48.5,56.2,-12.4,-7),
 SBP:R(L.SB,-6.2,6,-7.7,7.7),SBW:R(L.SB,6,45,-6,5.2),SBPOR:R(L.SB,48.5,56.2,7,12.4)};
const oct=(F,u,v,r,rot=22.5)=>Array.from({length:8},(_,i)=>{const a=(rot+i*45)*L.D2R;return F.w(u+r/Math.cos(22.5*L.D2R)*Math.cos(a),v+r/Math.cos(22.5*L.D2R)*Math.sin(a));});
o.OCT={T:oct(L.AB,0,0,10.6),NT:oct(L.NB,52.4,0.2,7.4),ST:oct(L.SB,52.4,0,7.4)};
for(const k in L.WS){const w=L.WS[k],F=L.frame(w.c[0],w.c[1],w.a);o.RECT[k]=R(F,-w.hl,w.hl,-w.hw,w.hw);}
const arc=(r,a0,a1)=>{const p=[];for(let a=a0;a<=a1+.01;a+=3)p.push(L.pol(r,a));return p;};
o.CLC=[...arc(L.ARC.clcF,L.ARC.a0,L.ARC.a1),...arc(L.ARC.clcB,L.ARC.a0,L.ARC.a1).reverse()];
o.ROWS=[L.ARC.rowIn,L.ARC.rim].map(r=>arc(r,135,242));
o.GATEP=['pin','col0','col1','pout','sign'].flatMap(k=>[1,-1].map(s=>L.AB.w(L.GATE.cu-L.GATE.r*Math.cos(L.GATE[k]*L.D2R),s*L.GATE.r*Math.sin(L.GATE[k]*L.D2R))));
fs.writeFileSync(path.join(os.tmpdir(), 'layout.json'), JSON.stringify(o));

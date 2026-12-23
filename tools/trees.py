# tree positions from the satellite image: dark, textured green = canopy. Output assets/trees.json: [x, y, kind, size, rot]; kinds: 0 broad, 1 tall/dark, 2 coconut, 3 small/shrub
import json, math, numpy as np, cv2, sys
sys.path.insert(0,'/home/user/saintgits-fps/tools')
from camera import LON0, LAT0
SAT=cv2.imread('/home/user/research/ref/sat_z19.jpg'); m=json.load(open('/home/user/research/ref/sat.json')); n=2**m['z']
X0=((LON0+180)/360*n-m['x0'])*256; Y0=((1-math.asinh(math.tan(math.radians(LAT0)))/math.pi)/2*n-m['y0'])*256; P=3.3958313893668257
L=json.load(open('/tmp/layout.json')); x0,y0,W,H=-420,-420,860,840; S=2  # 0.5 m raster
gx=(np.arange(W*S)+.5)/S+x0; gy=(np.arange(H*S)+.5)/S+y0; GX,GY=np.meshgrid(gx,gy)
# trees lean north-west in the image: about 6 m height -> shift
im=cv2.remap(SAT,(X0+(GX+1.0)*P).astype(np.float32),(Y0-(GY-1.6)*P).astype(np.float32),cv2.INTER_AREA if False else cv2.INTER_LINEAR); print('sat',SAT.shape)
B,G,R=[cv2.GaussianBlur(im[:,:,k].astype(np.float32),(0,0),1.5) for k in range(3)]; Y=.3*R+.59*G+.11*B
hi=im.astype(np.float32).mean(2); var=cv2.GaussianBlur((hi-cv2.GaussianBlur(hi,(0,0),4))**2,(0,0),4)**.5
green=(G>R*1.01)&(G>B*1.05); can=green&(Y<105)&(var>4.0); can=cv2.morphologyEx(can.astype(np.uint8),cv2.MORPH_OPEN,np.ones((5,5),np.uint8)); can=cv2.morphologyEx(can,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
# forbidden: buildings (grown), drives, lawns, courts, road
bad=np.zeros((H*S,W*S),np.uint8)
def poly(p,grow=0,val=1):
    q=(np.array([[(a-x0)*S,(b-y0)*S] for a,b in p])).astype(np.int32); t=np.zeros_like(bad); cv2.fillPoly(t,[q],1)
    if grow: t=cv2.dilate(t,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(int(grow*S*2+1),)*2))
    bad[t>0]=val
for k,p in L['FP'].items(): poly(p,2.2)
for d in ('RECT','OCT'):
    for k,p in L.get(d,{}).items(): poly(p,2.0)
def ell(g):
    if g['p']!='ellipse': return g['p']
    a=math.radians(g['a']); return [[g['c'][0]+g['rx']*math.cos(t)*math.cos(a)-g['ry']*math.sin(t)*math.sin(a),g['c'][1]+g['rx']*math.cos(t)*math.sin(a)+g['ry']*math.sin(t)*math.cos(a)] for t in np.linspace(0,6.28,40)]
for g in L['GROUND']:
    if g['k'] in('asphalt','lawn','court','tilec','paver'): poly(ell(g),.8)
R_=np.array(L['ROAD'],float)
for a,b in zip(R_[:-1],R_[1:]): cv2.line(bad,(int((a[0]-x0)*S),int((a[1]-y0)*S)),(int((b[0]-x0)*S),int((b[1]-y0)*S)),1,int(12*S))
A=L['ARC']; rr=np.hypot(GX-A['x'],GY-A['y']); an=np.degrees(np.arctan2(GY-A['y'],GX-A['x']))%360; bad[(rr>28)&(rr<81)&(an>146)&(an<240)]=1
for r in ([131,-14,145,26],[134,36,158,74],[162,33,178,62],[107,-36,133,-20],[114,-50,127,-38],[156,-120,205,14],[-64,18,-20,34]): poly([[r[0],r[1]],[r[2],r[1]],[r[2],r[3]],[r[0],r[3]]])
poly([[104,-166],[150,-140],[262,-128],[262,-242],[104,-242]]); poly([[-34,-198],[-10,-196.5],[30,-196],[74,-190.5],[84,-176],[90,-186],[95,-205],[98,-242],[-60,-242]]); d_bad=cv2.distanceTransform((bad==0).astype(np.uint8),cv2.DIST_L2,5)/S
ok=(can>0)&(bad==0); dist=cv2.distanceTransform(ok.astype(np.uint8),cv2.DIST_L2,5)/S
rng=np.random.default_rng(4); out=[]; occ=np.zeros_like(bad)
order=np.argwhere(ok); rng.shuffle(order); order=sorted(order.tolist(),key=lambda p:-min(dist[p[0],p[1]],4)+rng.random()*2.5)
for j,i in order:
    if occ[j,i]: continue
    x,y=gx[i],gy[j]; inner=-160<x<258 and -238<y<208; d=dist[j,i]; far=not inner; r=(10.5 if far else float(np.clip(4.6+.07*d_bad[j,i],4.6,8.2))) if d>1.6 else (12 if far else 4.4)
    occ=cv2.circle(occ,(i,j),int(r*S),1,-1); yy=Y[j,i]
    # paddy side (east/south, low) is coconut country
    pc=.30 if (x>150 or y<-195 or (x<-20 and y<-185)) else .10; k=2 if rng.random()<pc else (1 if yy<62 or rng.random()<.25 else 0)
    if d<1.2: k=3
    out.append([round(float(x),1),round(float(y),1),int(k),round(float((.62+.10*min(d,4))*(.85+.35*rng.random())*(1.45 if far else 1+.022*(r-4.6)*4)),2),int(rng.random()*360)])
# young coconut palms about 8 m apart in the open field (drone photo)
for yy in np.arange(-201,-238,-7.6):
    for xx in np.arange(-36,88,8.2):
        x=xx+rng.uniform(-2.2,2.2)+(yy%2)*4; y=yy+rng.uniform(-2,2)
        if x>72+(-198-y)*.35: continue
        out.append([round(float(x),1),round(float(y),1),2,round(float(rng.uniform(.38,.56)),2),int(rng.random()*360)])
inn=[t for t in out if -160<t[0]<258 and -238<t[1]<208]; print('trees',len(out),'inside',len(inn),{k:sum(1 for t in inn if t[2]==k) for k in range(4)})
json.dump(out,open('/home/user/saintgits-fps/assets/trees.json','w'),separators=(',',':'))
v=im.copy(); v[bad>0]=(v[bad>0]*.6+np.array([60,60,160])*.4).astype(np.uint8)
for x,y,k,s,r in out: cv2.circle(v,(int((x-x0)*S),int((y-y0)*S)),int(3*S*s),[(60,220,255),(0,120,255),(255,255,0),(255,0,255)][k],1)
v=v[::-1]; a=v[int((H-(220-y0))*S):int((H-(-240-y0))*S),int((-170-x0)*S):int((260-x0)*S)]; cv2.imwrite('/tmp/trees.jpg',cv2.resize(a,None,fx=1.3,fy=1.3)); print(a.shape)

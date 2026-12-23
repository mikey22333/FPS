# Levels marked in tools/zat.py / levels.py were measured in the calibrated drone photo (0 = drive in front of the Admin Block).
# Solves the campus terrain: known pads/roads are fixed, everything between is relaxed (screened Poisson) towards the DEM.
import json, math, numpy as np, scipy.sparse as sp, scipy.sparse.linalg as sla
from scipy.ndimage import gaussian_filter, map_coordinates
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS=None
L=json.load(open('/tmp/layout.json'))
X0,X1,Y0,Y1=-160,260,-240,210; W=X1-X0+1; H=Y1-Y0+1
XX,YY=np.meshgrid(np.arange(X0,X1+1),np.arange(Y0,Y1+1))   # row = y ascending
A=np.array(Image.open('/home/user/research/ref/cop30.tif')).astype(float); As=gaussian_filter(A[1500:2100,1700:2300],1.0)
LAT0,LON0=9.50996,76.55072
def dsm(x,y):
    lat=LAT0+y/110574; lon=LON0+x/(111320*math.cos(math.radians(LAT0)))
    return map_coordinates(As,[(10-lat)*3600-1500,(lon-76)*3600-1700],order=1)
REF=16.8
base=dsm(XX.astype(float),YY.astype(float))-REF
tree=np.where(base+REF>9,9.5,np.clip(base+REF-2.0,0,9.5))   # canopy height guess: none on the paddy
prior=base-tree
Z=np.full((H,W),np.nan)
c,s=math.cos(math.radians(13.4)),math.sin(math.radians(13.4))
U=(XX-1)*c+(YY+8)*s
zf=np.interp(U,[22,34,43,50,62,72,80],[0,-.2,-.45,-1.0,-2.6,-3.9,-4.4])
def mask(p,grow=0):
    im=Image.new('L',(W,H)); q=[(x-X0,y-Y0) for x,y in p]; d=ImageDraw.Draw(im); d.polygon(q,fill=1)
    if grow: d.line(q+[q[0]],fill=1,width=grow)
    return np.array(im).astype(bool)
def put(p,z,grow=0):
    m=mask(p,grow); Z[m]=(z[m] if isinstance(z,np.ndarray) else z)
def path(pts,zs,w):
    # constant-width ribbon with interpolated level
    P=np.array(pts,float); best=np.full((H,W),1e9); zz=np.zeros((H,W))
    for i in range(len(P)-1):
        a,b=P[i],P[i+1]; d=b-a; l2=d@d
        t=np.clip(((XX-a[0])*d[0]+(YY-a[1])*d[1])/l2,0,1); dist=np.hypot(XX-a[0]-t*d[0],YY-a[1]-t*d[1])
        m=dist<best; best[m]=dist[m]; zz[m]=(zs[i]+t*(zs[i+1]-zs[i]))[m]
    m=best<=w/2; Z[m]=zz[m]
G={}
for g in L['GROUND']: G.setdefault(g['k'],[]).append(g['p'])
R=L['RECT']; F=L['FP']; C=L['ARC']; RR=np.hypot(XX-C['x'],YY-C['y']); AN=np.degrees(np.arctan2(YY-C['y'],XX-C['x']))%360
# --- west side: CLC plateau, auditorium, AK, back lanes
m=(RR>=C['rim']+.4)&(RR<=C['clcB'])&(AN>C['a0']-1)&(AN<226); Z[m]=4.9
path([(-69,24),(-69,8),(-68,-8),(-70,-13)],[5.2,5.2,4.9,4.6],7)
put(F['AUD1'],4.2,2); put([(-66,-20),(-62,-18),(-58,-30),(-63,-32)],4.6)
put(F['AUD2'],-.4,2); path([(-62,-34),(-59,-42),(-53,-52),(-46,-62),(-42,-70)],[3.4,2.4,1.3,.2,-.7],5)
put(F['AK'],-.6,3); put([(-90,-64),(-58,-64),(-50,-66),(-60,-62)],.1)
path([(-41,-72),(-40,-84),(-37,-98),(-20,-99),(0,-97)],[-.8,-1.0,-1.5,-1.7,-1.7],6)
put(F['VB'],-1.5,2); put([(-31,-66),(-27,-60),(-21,-60),(-24,-63)],-.3)
put([(-90,30),(-90,-10),(-94,-10),(-94,30)],7.5)
# --- rear lane, stage, link lanes
put([(-24.6,36.4),(-20.6,18),(-17.2,6),(-21,-5),(-21.5,-12),(-19.5,-20),(-15,-28),(-9.5,-33),(-7,-44),(-3.8,-56),(-1.5,-60),(3,-60),(7,-58),(-4,-20),(-9,-8),(-11,10),(-17,36)],0.0)
m=(RR>=C['rowIn'])&(RR<=C['rim'])&(U<C['cutU'])&(AN>120)&(AN<250); Z[m]=np.maximum((RR-C['rowIn'])/(C['rim']-C['rowIn'])*4.9-.6,0.0)[m]   # level in front of the first row, or the first step gets too high
path([(-23,38),(-31,32),(-39,24.5),(-45,17)],[.25,2.0,4.3,4.9],8)
path([(-29,-41.5),(-21,-50),(-12,-55),(-1.5,-58.5)],[4.9,4.2,2.3,.1],5)
path([(-22,40),(-26.5,52),(-29,66),(-32,84)],[.3,.6,.4,.2],6); put([(-34,76),(-20,72),(3,74),(4,90),(-12,94),(-34,92)],0.0)
put(F['RB'],2.0,1); put([(-63,35),(-46,29.5),(-40.5,31.5),(-37.5,33.5),(-34,28),(-40,22),(-48,18),(-63,24)],4.9)
path([(4,-62),(5.4,-70),(8,-84),(11.5,-97)],[-.05,-.3,-.9,-1.6],6)
path([(11.5,-98),(15,-105),(19,-113)],[-1.6,-4.9,-8.0],8); put([(9,-114),(22,-114),(29,-117),(25,-127),(14,-128),(8,-122)],-8.2)
path([(18.5,-129),(20.5,-138)],[-8.2,-11.4],7); put([(18,-141),(31,-143),(34,-149),(18,-150)],-12.6)
# --- front: drives, lawns, pavers, gate
for g in L['GROUND']:
    if g['k']=='asphalt' and g['p'][0][0]<0: put(g['p'],zf)
    if g.get('id') in('north','south','oval','heart'): put(g['p'],zf+(.10 if g['id']!='heart' else .16))
put(R['ABN'],-.1,2); put(R['ABS'],-.1,2); put(R['ABPN'],-.1,2); put(R['ABPS'],-.1,2); put(L['OCT']['T'],-.1,1)
nl=[(59,46),(55.5,55),(53.5,62),(51.5,70),(49,76),(46,80.5),(41,82),(39,78),(39,73),(33,57),(26,54.5),(36,49.5),(47,44.6),(52,43)]; put(nl,-2.5)
path([(55,34),(55,40),(54,46)],[-2.5,-2.6,-2.6],5)
sl=[(73,-34),(73,-48),(74,-56),(69,-62),(58,-53),(44,-57.5),(35,-60.5),(48,-53),(62,-42),(69,-34)]; put(sl,-2.6); path([(71,-17),(71.5,-26),(71,-36)],[-3.9,-3.2,-2.6],5)
put(R['NBP'],-.1,1); put(R['NBW'],-1.4); put(L['OCT']['NT'],-2.6,1); put(R['NB2'],-2.4,2); put(R['NBO'],-2.4,1)
put(R['SBP'],-1.2); 
put([(22,-76.5),(60,-67.5),(60,-56),(20,-66)],np.interp(XX,[20,60],[-2.2,-4.1])); put(L['OCT']['ST'],-3.8,1)
path([(22,-81),(40,-77),(58,-72.8),(68,-69)],[-2.6,-3.6,-4.2,-4.6],4)
put(R['RED'],-8.4,5); put(R['YEL'],-9.4,5); put([(60,-76),(68,-76),(68,-86),(63,-98),(58,-104),(54,-94)],-9.0)
for g in G['asphalt'][2:3]: put(g,-4.4,2)
put(G['court'][0],-5.0,1); put(G['court'][1],-4.9,1)
put(G['asphalt'][1],-4.3-(XX-75)*.022,1)
# --- public road
path(L['ROAD'],L['ROADZ'],10)
# --- workshops
put(G['tilec'][0],-13.2,2); put(R['WS'],-8.6,1); put([(-46,-124),(-42,-124),(-43,-140),(-46,-140)],-8.6); path([(-42,-141),(-35,-149),(-29,-156)],[-8.8,-11.0,-13.2],5)
for k in('LAB','MECH','ELECW','ELECE','SHED1','SHED2','TALL'): put(R[k],-13.4,2)
put(R['LABE1'],-9.4,1); put(R['LABE2'],-13.4,1); put([(-46,-192),(74,-190),(74,-196),(-46,-198)],-14.4)
# --- east side
put([(97,-117),(95.5,-106),(92,-98),(107,-74),(130,-74),(147,-91),(148.8,-98),(143.8,-103.6),(140,-106),(140,-117)],-11.6); put([(97,-115),(139,-116),(139,-134),(97,-133)],-11.2)
put([(84,-131),(98,-133),(106,-140),(134,-139),(112,-146),(104,-156),(94,-164),(88,-150)],np.interp(XX,[84,106],[-9.7,-11.0]))
path([(134,-139),(148,-130),(158,-119),(174,-118),(190,-123.5),(206,-119),(222,-122)],[-11.2,-11.8,-12.4,-13,-13.7,-14.1,-14.5],5)
zg=np.interp(XX,[138,152,175,200,214],[-11.6,-12.2,-13.4,-14.2,-14.6]); put([(165,18),(180,20),(194,12),(199,-8),(200,-40),(203,-66),(205,-86),(211,-104),(212,-114),(190,-118),(172,-114),(157,-114),(152,-106),(152,-90),(146,-76),(145,-56),(148,-42),(154,-26),(161,-15),(163,0)],zg)
put([(110,-49.5),(137,-49.5),(137,-64),(110,-64)],-10.2,1); put([(114.5,-33.5),(133,-34.5),(131,-47),(114.5,-47.6)],-9.6); put([(118,-22),(131,-23.5),(131,-32),(118,-31)],-8.8,1)
path([(131.2,6),(130.7,-4),(131.6,-11),(134,-16.5),(135.2,-24),(134.2,-32)],[-7.7,-7.8,-8.0,-8.4,-8.9,-9.5],4.6); path([(140.2,-11),(141.4,-18),(141.6,-27),(144,-36),(148,-42)],[-8.3,-9.2,-10.1,-11.0,-11.7],2.4)
put([(131,-12.4),(144.4,-12.4),(148.5,-3),(148.5,10),(143.6,25),(133.4,25)],-7.9,1); path([(111,9),(119,8.5),(131,6)],[-4.9,-5.6,-7.7],4); put([(108,-6),(113,1),(118,-3),(112,-9)],-5.3)
put([(136,73),(136,39),(156,39),(156,73)],-11.6,2); put([(164,60),(176,60),(176,34),(164,34)],-12.2)
path([(108,60),(118,52),(126,44)],[-4.2,-6.4,-9.0],6)
# --- hostels
put(F['LHI'],.2,2); put(F['LH'],.0,2); path([(-14,88),(-14,112),(-24,130),(-33,140),(-33,150)],[0,.2,.3,.3,.3],12)
path([(-150,95),(-120,60),(-128,40),(-150,10)],[2.5,6,7,6],6)
known=~np.isnan(Z); b=np.zeros_like(known); b[0,:]=b[-1,:]=b[:,0]=b[:,-1]=True; Z[b&~known]=prior[b&~known]; known|=b
N=W*H; idx=np.arange(N).reshape(H,W); lam=1/20**2
main=np.ones(N); rhs=np.zeros(N); fr=~known.ravel(); main[fr]=4+lam; rhs[fr]=lam*prior.ravel()[fr]; rhs[~fr]=Z.ravel()[~fr]
rows=[];cols=[];jj,ii=np.where(~known)
for dy,dx in((0,1),(0,-1),(1,0),(-1,0)): rows.append(idx[jj,ii]); cols.append(idx[jj+dy,ii+dx])
rows=np.concatenate(rows);cols=np.concatenate(cols)
M=sp.csr_matrix((np.r_[main,-np.ones(len(rows))],(np.r_[np.arange(N),rows],np.r_[np.arange(N),cols])),shape=(N,N))
z=sla.spsolve(M.tocsc(),rhs).reshape(H,W)
# soften the 1 m stairs between neighbouring pads a little, keep built pads flat
k=gaussian_filter(z,.8); hard=known.copy(); z=np.where(hard,z*.65+k*.35,k)
np.save('/tmp/terrain.npy',z)
q=np.round(z*100).astype('<i2'); q.tofile('/home/user/saintgits-fps/assets/terrain.bin')
# far terrain 3.2 km square, 50 m cells
fx=np.arange(-1600,1601,50.0); FX,FY=np.meshgrid(fx,fx); As=gaussian_filter(A[1200:2400,1400:2600],1.4)
def dsm2(x,y):
    lat=LAT0+y/110574; lon=LON0+x/(111320*math.cos(math.radians(LAT0)))
    return map_coordinates(As,[(10-lat)*3600-1200,(lon-76)*3600-1400],order=1)
fz=dsm2(FX,FY)-REF; np.round(fz*100).astype('<i2').tofile('/home/user/saintgits-fps/assets/far.bin')
json.dump({'x0':X0,'y0':Y0,'w':W,'h':H,'fx0':-1600,'fstep':50,'fn':len(fx)},open('/home/user/saintgits-fps/assets/terrain.json','w'))
print(W,H,z.min(),z.max(),'known',known.mean())
import os; os.environ['MPLCONFIGDIR']='/tmp/mpl'
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; from matplotlib.colors import LightSource
ls=LightSource(135,45); f,a=plt.subplots(figsize=(14,15)); rgb=ls.shade(z,plt.cm.terrain,vert_exag=2,blend_mode='soft',vmin=-16,vmax=10)
a.imshow(rgb,origin='lower',extent=(X0,X1,Y0,Y1)); cs=a.contour(XX,YY,z,levels=range(-16,11,1),colors='k',linewidths=.35); a.clabel(cs,cs.levels[::2],fontsize=7); a.grid(alpha=.3); f.savefig('/tmp/terrain.png',dpi=80,bbox_inches='tight')

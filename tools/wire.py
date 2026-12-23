# draws the layout as a wireframe over the drone photo
import json,sys,numpy as np; sys.path.insert(0,'/home/user/saintgits-fps/tools')
from camera import *; from PIL import Image, ImageDraw
L=json.load(open('/tmp/layout.json'))
IM=Image.open('/home/user/image-search/saintgits-college-of-engineering-main-ga-1.jpg').convert('RGB')
H=dict(ABN=11.5,ABS=11.5,ABPN=11.6,ABPS=11.6,PORCH=8.4,NBP=11.35,NBW=10.1,NB2=10.1,NBO=12.4,NBPOR=6.1,SBP=11.35,SBW=10.1,SBPOR=6.1,WS=0,LAB=0,LABE1=0,LABE2=0,MECH=-4.5,ELECW=-4.5,ELECE=-4.5,SHED1=-4.5,SHED2=-4.5,TALL=7.5,RED=-2,YEL=-3.5)
FH=dict(RB=17.5,VB=20,AK=0,AUD1=9,AUD2=9,ARTS=3.5,LHI=15,LH=11)
def draw(cam,box,out,W=1500,ground=True,pts=(),blds=True,H=H,FH=FH,extra=()):
    x0,y0,x1,y1=box; s=W/(x1-x0); c=IM.crop(box).resize((W,int((y1-y0)*s)),Image.LANCZOS); d=ImageDraw.Draw(c)
    def ln(P,col,w=1,close=True):
        q=cam(P); q=(q-[x0,y0])*s
        if close: q=np.vstack([q,q[:1]])
        for a,b in zip(q[:-1],q[1:]):
            if np.isfinite([*a,*b]).all() and max(map(abs,[*a,*b]))<9000: d.line([*a,*b],fill=col,width=w)
    def prism(p,h,col):
        ln([[x,y,gz(x,y)] for x,y in p],(255,90,90)); ln([[x,y,h] for x,y in p],col,2)
        for x,y in p: ln([[x,y,gz(x,y)],[x,y,h]],col,1,False)
    if ground:
        for g in L['GROUND']:
            if g['k'] in('lawn','asphalt'): ln([[x,y,gz(x,y)] for x,y in g['p']],(80,255,80) if g['k']=='lawn' else (90,190,255))
        ln([[x,y,z] for (x,y),z in zip(L['ROAD'],L['ROADZ'])],(0,0,255),2,False)
    if blds:
        for k,p in L['RECT'].items(): prism(p,H.get(k,5),(255,255,0))
        for k,h in (('T',15.5),('NT',13.4),('ST',13.4)): prism(L['OCT'][k],h,(0,255,255))
        for k,p in L['FP'].items():
            if k!='AK': prism(p,FH[k],(255,170,0))
        prism(L['CLC'],15.7,(255,120,255))
    for P,q in pts:
        a=(cam([P])[0]-[x0,y0])*s; b=((np.array(q)-[x0,y0])*s); d.line([*a,*b],fill=(255,0,0),width=2); d.ellipse([b[0]-4,b[1]-4,b[0]+4,b[1]+4],outline=(255,0,0),width=2)
    for e in extra: ln(*e)
    for g in range(0,int(x1-x0),500): d.text((g*s+2,2),str(int(x0+g)),fill=(255,255,255))
    for g in range(0,int(y1-y0),500): d.text((2,g*s+2),str(int(y0+g)),fill=(255,255,255))
    c.save(out,quality=88)
if __name__=='__main__': draw(dji(),(0,0,5472,3078),'/tmp/w0.jpg',1700)

# mean sRGB of the same map points in the drone photo and in a render from the same camera (r = path of a 1500 px wide full-frame render)
import cv2, numpy as np, json, sys
sys.path.insert(0,'/home/user/saintgits-fps/tools')
from camera import Cam, gz
ph=cv2.imread('/home/user/image-search/saintgits-college-of-engineering-main-ga-1.jpg'); r=cv2.imread(sys.argv[1] if len(sys.argv)>1 else '/tmp/r2.jpg'); k=ph.shape[1]/r.shape[1]; cam=Cam(*json.load(open('/home/user/saintgits-fps/tools/camera.json')))
P={'college ground A':(178,-40,None),'college ground B':(170,-70,None),'college ground C':(188,-20,None),'college ground D':(160,-100,None),'road':(80.5,-139,None),'road junction':(99,20,None),'soil parking AS':(98,-134,None),
 'workshop court':(24,-160,None),'lawn heart':(54,8,None),'south field':(20,-205,None),'paver slope VB':(8,-90,None),
 'tile S block':(38,-62.5,12.5),'tile LAB':(-6,-149,0),'tile LABE2':(46,-139,1.0),'tile AS west':(98,-93,2.5),'shed MECH':(-10.7,-169,-6.5),'shed ELECE':(20.5,-184,-6.5),'shed SHED1':(52.8,-158,-7),'shed ELECW':(-14.2,-185,-6.5),'white wall VB':(-12,-86.4,15),'flat roof AK':(-65,-90,30)}
for n,(x,y,z) in P.items():
    z=gz(x,y) if z is None else z; u,v=cam((x,y,z))[0]; a=int(18); p=ph[int(v)-a:int(v)+a,int(u)-a:int(u)+a].reshape(-1,3).mean(0)[::-1]; q=r[int(v/k)-3:int(v/k)+4,int(u/k)-3:int(u/k)+4].reshape(-1,3).mean(0)[::-1]; print(f'{n:18s} px {int(u):5d},{int(v):5d}  photo {np.round(p).astype(int)}  render {np.round(q).astype(int)}')

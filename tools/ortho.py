# projects the drone photo onto the terrain (orthophoto) and pairs it with the satellite crop
import sys, json; sys.path.insert(0,'/home/user/saintgits-fps/tools'); sys.path.insert(0,'/home/user/research/ref')
from camera import *; import cv2, grid as g; from PIL import Image
IM=cv2.imread('/home/user/image-search/saintgits-college-of-engineering-main-ga-1.jpg')
def ortho(cam,cx,cy,hw,hh,res=.12,dz=0,zf=None):
    xs=np.arange(cx-hw,cx+hw,res); ys=np.arange(cy+hh,cy-hh,-res); X,Y=np.meshgrid(xs,ys)
    i=np.clip(X-T['x0'],0,T['w']-1.001); j=np.clip(Y-T['y0'],0,T['h']-1.001); Z=cv2.remap(TZ.astype(np.float32),i.astype(np.float32),j.astype(np.float32),cv2.INTER_LINEAR)+dz
    if zf is not None: Z[:]=zf
    q=cam(np.stack([X.ravel(),Y.ravel(),Z.ravel()],1)).astype(np.float32); return cv2.remap(IM,q[:,0].reshape(X.shape),q[:,1].reshape(X.shape),cv2.INTER_LINEAR)
def pair(cam,cx,cy,hw,hh,out,W=800,**k):
    o=ortho(cam,cx,cy,hw,hh,res=2*hw/W,**k); g.grid(cx,cy,hw,hh,'/tmp/_g.jpg',W=o.shape[1],step=k.pop('step',10) if False else 10); s=cv2.imread('/tmp/_g.jpg'); s=cv2.resize(s,(o.shape[1],o.shape[0]))
    for x in range(int(math.ceil((cx-hw)/10)*10),int(cx+hw)+1,10): cv2.line(o,(int((x-cx+hw)/(2*hw)*o.shape[1]),0),(int((x-cx+hw)/(2*hw)*o.shape[1]),o.shape[0]),(0,255,255),1)
    for y in range(int(math.ceil((cy-hh)/10)*10),int(cy+hh)+1,10): cv2.line(o,(0,int((cy+hh-y)/(2*hh)*o.shape[0])),(o.shape[1],int((cy+hh-y)/(2*hh)*o.shape[0])),(255,255,0),1)
    cv2.imwrite(out,np.hstack([s,o]),[1,88])
if __name__=='__main__':
    cam=Cam(*json.load(open('/home/user/saintgits-fps/tools/camera.json'))); pair(cam,50,5,55,55,'/tmp/o1.jpg'); pair(cam,140,10,60,70,'/tmp/o2.jpg')

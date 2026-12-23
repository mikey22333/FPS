# height of flat patches: slide the assumed level z until the drone photo, projected to map space, best matches the satellite
import sys, json; sys.path.insert(0,'/home/user/saintgits-fps/tools'); sys.path.insert(0,'/home/user/research/ref')
from camera import *; import cv2
IM=cv2.imread('/home/user/image-search/saintgits-college-of-engineering-main-ga-1.jpg'); SAT=cv2.imread('/home/user/research/ref/sat_z19.jpg'); m=json.load(open('/home/user/research/ref/sat.json'))
n=2**m['z']; X0=((LON0+180)/360*n-m['x0'])*256; Y0=((1-math.asinh(math.tan(math.radians(LAT0)))/math.pi)/2*n-m['y0'])*256; P=3.3958313893668257
C=Cam(*json.load(open('/home/user/saintgits-fps/tools/camera.json')))
def smp(im,x,y): return cv2.remap(im,x.astype(np.float32),y.astype(np.float32),cv2.INTER_LINEAR).astype(np.float32)
def feat(a): 
    a=cv2.GaussianBlur(a,(0,0),1.6); L=cv2.cvtColor(np.clip(a,0,255).astype(np.uint8),cv2.COLOR_BGR2LAB).astype(np.float32); out=[]
    for k,w in ((0,1.),(1,1.6),(2,1.2)): ch=L[:,:,k]; ch=(ch-ch.mean())/(ch.std()+4); out.append(ch*w); gx=cv2.Sobel(ch,cv2.CV_32F,1,0); gy=cv2.Sobel(ch,cv2.CV_32F,0,1); out+= [gx*.6*w,gy*.6*w]
    return np.stack(out)
def ncc(a,b): a=a-a.mean((1,2),keepdims=True); b=b-b.mean((1,2),keepdims=True); return float((a*b).sum()/np.sqrt((a*a).sum()*(b*b).sum()))
def level(x,y,hw,hh=None,rot=0,zr=(-18,24),ground=None,res=.3,lean=True,dxy=(-1,-.5,0,.5,1)):
    hh=hh or hw; u,v=np.meshgrid(np.arange(-hw,hw,res),np.arange(hh,-hh,-res)); c,s=math.cos(math.radians(rot)),math.sin(math.radians(rot)); X=x+u*c-v*s; Y=y+u*s+v*c; g0=gz(x,y) if ground is None else ground; best=[]
    for z in np.arange(zr[0],zr[1],.5):
        h=(z-g0) if lean else 0; fs=feat(smp(SAT,X0+(X+.18*h)*P,Y0-(Y-.27*h)*P))
        for dx in dxy:
            for dy in dxy:
                q=C(np.stack([(X+dx).ravel(),(Y+dy).ravel(),np.full(X.size,z)],1)); best.append((ncc(fs,feat(smp(IM,q[:,0].reshape(X.shape),q[:,1].reshape(X.shape)))),z,dx,dy))
    best.sort(reverse=True); z=best[0][1]; alt=[b for b in best if abs(b[1]-z)>2.5][0]; return best[0],alt
if __name__=='__main__':
    T_=[('zebra',98.7,12,7),('court',146.5,56,11,17),('oval',26,-2,10,12),('n-lawn tip',20,24,9),('heart W',41,6,9),('work court',24,-161,17,12),('street N',98,28,9),('street S',84,-150,9),('road -100',77,-102,8),('road -120',78,-121,8),('ground path',146,-36,10),('ground E',176,-10,16),('ground goal',160,-60,14),('arts yard S',118,-142,20,6),('road bend E',150,-128,12)]
    for t in T_: r,a=level(*t[1:4],t[4] if len(t)>4 else None,zr=(-20,4),lean=False); print('%-12s z %6.1f ncc %.2f shift %s | next %.1f %.2f | terrain now %.1f'%(t[0],r[1],r[0],r[2:],a[1],a[0],gz(t[1],t[2])))

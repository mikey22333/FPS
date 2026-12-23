# orientation + focal length from building edges (vertical and the known block headings), independent of any height guess
import sys, json; sys.path.insert(0,'/home/user/saintgits-fps/tools')
from camera import *; import cv2; from scipy.optimize import least_squares
def segs():
    g=cv2.imread('/home/user/image-search/saintgits-college-of-engineering-main-ga-1.jpg',0); l=cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD).detect(g)[0][:,0,:]
    L=np.hypot(l[:,2]-l[:,0],l[:,3]-l[:,1]); return l[L>45],L[L>45]
def vp(c,d): F,R,U=c.basis(); d=np.array(d,float); return np.array([d@R,-(d@U),d@F])   # homogeneous direction in image axes
def resid(c,S,d):
    v=vp(c,d); f=c.p[6]; vx,vy,vw=v[0]*f,v[1]*f,v[2]; mx,my=(S[:,0]+S[:,2])/2-c.W/2,(S[:,1]+S[:,3])/2-c.H/2
    dx,dy=vx-mx*vw,vy-my*vw; sx,sy=S[:,2]-S[:,0],S[:,3]-S[:,1]; cr=dx*sy-dy*sx; return np.degrees(np.arcsin(np.clip(cr/(np.hypot(dx,dy)*np.hypot(sx,sy)),-1,1)))
if __name__=='__main__':
    S,L=segs(); print('segments',len(S)); base=json.load(open('/home/user/saintgits-fps/tools/camera.json')); hd=lambda a:(math.cos(math.radians(a)),math.sin(math.radians(a)),0)
    # region boxes with their known heading (map frame) so segments are only compared with their own building
    REG=[((2550,700,3560,1700),13.0),((1700,1050,2300,1500),12.9),((3000,2200,3900,2900),-1.0)]
    def run(p0,tol,free_f=True):
        def f(v,full=False):
            c=Cam(*base[:3],*v[:4]); r=resid(c,S,(0,0,1)); w=np.sqrt(L/100); V=np.where(np.abs(r)<tol)[0]; return r,w,V
        r,w,V=f(p0); 
        def g(v): c=Cam(*base[:3],*v[:4]); return np.concatenate([resid(c,S[V],(0,0,1))*w[V]/.5,[(v[3]-3648)/40]])
        s=least_squares(g,p0,loss='cauchy',x_scale=[1,1,1,50]); return s.x,len(V)
    p=np.array(base[3:]); 
    for tol in (3,2,1.2,.8,.6): p,n=run(p,tol); print('tol',tol,'n',n,'yaw %.3f pitch %.3f roll %.3f f %.1f'%tuple(p),' f/tan(pitch) %.0f'%(p[3]/math.tan(math.radians(-p[1]))))
    # scan pitch to show how sharp the optimum is (f fixed at the EXIF value)
    for f in (3620,3648,3680):
        best=[]
        for pt in np.arange(-31,-26,.05):
            for rl in np.arange(-.8,.81,.1):
                c=Cam(*base[:3],p[0],pt,rl,f); r=np.abs(resid(c,S,(0,0,1))); best.append(((np.exp(-(r/.35)**2)*L).sum(),pt,rl))
        best.sort(reverse=True); print('f',f,'best pitch/roll',[(round(b[0]),round(b[1],2),round(b[2],2)) for b in best[:4]])

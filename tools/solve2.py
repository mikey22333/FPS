# final pose: vertical edges + block headings (orientation, f) + surveyed landmarks (position). Unknown landmark heights are solved.
import sys, json; sys.path.insert(0,'/home/user/saintgits-fps/tools')
from camera import *; from orient import segs,resid; from solve_camera import PTS as P0, NB, SB, AB; from scipy.optimize import least_squares
S,L=segs(); hd=lambda a:(math.cos(math.radians(a)),math.sin(math.radians(a)),0)
BOX=[((2990,790,3460,1010),11.2),((2500,1290,3260,1700),13.5),((2100,1100,2400,1500),13.0),((600,2150,1700,2700),6.0),((2350,1150,2900,1300),13.4)]
def inb(b): mx,my=(S[:,0]+S[:,2])/2,(S[:,1]+S[:,3])/2; return (mx>b[0])&(mx<b[2])&(my>b[1])&(my<b[3])
drop={'arts S','mech W','shed2 W','heart NW','pillar E1','pillar E2','arts SW','arts W','arts SE','arts E','mech E','elec E','elec W'}
PTS=[p for p in P0 if p[0] not in drop]+[('planter N',(30.4,12.0),0,.25,(3153,1147)),('planter S',(37,-12.4),-.1,.25,(3078,1256)),('oval W',(18.4,1),0,.2,(2937,1172)),('n lawn S',(12.5,8.5),0,.3,(2966,1098)),('court NW',(136.5,71.3),-13,4,(4546,1331)),('court SW',(136.5,40),-13,4,(4468,1461))]
sg=np.array([4,4,40,8,.5,.5,30])
def solve(PTS,v0,verbose=True):
    n=len(PTS); z0=[p[2] if isinstance(p[2],(int,float)) else 15 for p in PTS]; UV=np.array([p[4] for p in PTS]); pri=np.array([167.1,-261.6,115,-37.2,-28.4,0,3648])
    def f(v):
        c=Cam(*v[:7]); r=[]
        a=resid(c,S,(0,0,1)); w=np.sqrt(L/60)*np.exp(-(a/1.5)**2); r.append(1.4*w*np.tanh(a/1.0))
        for b,h in BOX:
            m=inb(b)
            for ang in (h,h+90): a=resid(c,S[m],hd(ang)); w=np.sqrt(L[m]/60)*np.exp(-(a/1.5)**2); r.append(1.0*w*np.tanh(a/1.0))
        P=[[p[1][0],p[1][1],z] for p,z in zip(PTS,v[7:])]; e=(c(P)-UV)/7; r.append((np.tanh(np.nan_to_num(e,nan=9)/5)*5).ravel()); r.append((v[:7]-pri)/sg)
        r.append([(z-p[2])/p[3] for p,z in zip(PTS,v[7:]) if isinstance(p[2],(int,float))]); return np.concatenate(r)
    s=least_squares(f,np.concatenate([v0,z0]),x_scale=np.concatenate([[1,1,1,.1,.1,.1,10],np.ones(n)])); c=Cam(*s.x[:7])
    if verbose:
        sd=np.sqrt(np.diag(np.linalg.pinv(s.jac.T@s.jac))); print('pose x %.2f y %.2f z %.2f yaw %.3f pitch %.3f roll %.3f f %.1f'%tuple(c.p),' sd',np.round(sd[:7],2))
        for p,z,e in zip(PTS,s.x[7:],sd[7:]): q=c([[*p[1],z]])[0]; print('  %-14s z %6.2f ±%.2f  px err %6.1f %6.1f'%(p[0],z,e,q[0]-p[4][0],q[1]-p[4][1]))
        for nm,m,d in [('vertical',np.ones(len(S),bool),(0,0,1))]+[('h%.1f+%d'%(h,k),inb(b),hd(h+k)) for b,h in BOX for k in (0,90)]:
            a=resid(c,S[m],d); g=np.abs(a)<1.2; print('   %-10s n %3d  median %.2f  mad %.2f'%(nm,g.sum(),np.median(a[g]) if g.any() else 9,np.median(np.abs(a[g])) if g.any() else 9))
    return c,s.x[7:]
if __name__=='__main__':
    b=json.load(open('/home/user/saintgits-fps/tools/camera.json')); b[4]=-29.2; b[5]=.85; b[6]=3648
    c,z=solve(PTS,np.array(b)); json.dump(list(c.p),open('/home/user/saintgits-fps/tools/camera.json','w'))

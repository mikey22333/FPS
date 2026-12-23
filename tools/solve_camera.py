# Refines the DJI camera pose by least squares against surveyed map points. Heights marked None are solved for.
import sys, json; sys.path.insert(0,'/home/user/saintgits-fps/tools')
from camera import *; from scipy.optimize import least_squares
def fr(ox,oy,a): c,s=math.cos(math.radians(a)),math.sin(math.radians(a)); return lambda u,v:(ox+u*c-v*s,oy+u*s+v*c)
AB,NB,SB=fr(1,-8,13.4),fr(-14.3,56.1,11.2),fr(15.2,-71.1,13.5)
M=fr(-10.7,-165.8,4.8); E=fr(20.5,-180.8,6); S2=fr(60.7,-173.8,18)
PTS=[ # name, (x,y), z or None (solved) or 'group' (shared unknown), z-prior sigma, pixel
 ('oval',(25.9,-2),.1,.2,(3031,1182)),('court circle',(146.6,55.5),-9.0,3,(4630,1424)),('zebra',(98.7,12),-3.8,.8,(3908,1395)),
 ('pillar E1',(114.5,26),-3.8,.8,(4072,1322)),('pillar E2',(118.6,13.9),-4.0,.8,(4155,1396)),
 ('heart NW',(38,24.6),-.4,.3,(3247,1143)),('north lawn E',(24.8,27),-.1,.3,(3182,1055)),
 ('NB apex',NB(52.4,0),None,0,(3501,757)),('SB apex',SB(52.4,0),None,0,(3155,1292)),('AB apex',(1,-8),None,0,(2755,820)),('NB pav',NB(0,0),None,0,(2975,741)),('SB pav',SB(0,0),None,0,(2447,1236)),
 ('mech E',M(18.6,0),'shed',0,(1431.8,2126.5)),('mech W',M(-18.6,0),'shed',0,(891.4,1951.7)),('elec E',E(18.5,0),'shed',0,(1613.8,2470.5)),('elec W',E(-18.5,0),'shed',0,(1080.6,2255.5)),('shed2 W',S2(-11.6,0),'shed',0,(1694,2507.8)),
 ('arts S',(139.7,-104),'arts',0,(4087,2353)),('arts SE',(149.7,-98.5),'arts',0,(4201,2338)),('arts E',(149.7,-92),'arts',0,(4229,2265)),('arts SW',(97.2,-103),'arts',0,(3255,2038)),('arts W',(85.7,-96.5),'arts',0,(3117,1935)),
]
def solve(PTS,p0=None,sg=(4,4,15,5,1.0,.5,60),verbose=True,loss='soft_l1'):
    c0=dji() if p0 is None else Cam(*p0); G=[]; idx=[]
    for i,p in enumerate(PTS):
        k=p[2] if isinstance(p[2],str) else i
        if k not in G: G.append(k)
        idx.append(G.index(k))
    first=[idx.index(j) for j in range(len(G))]; z0=[PTS[i][2] if isinstance(PTS[i][2],(int,float)) else -2 for i in first]; UV=np.array([p[4] for p in PTS])
    def f(v):
        c=Cam(*v[:7]); Z=v[7:]; P=[[p[1][0],p[1][1],Z[j]] for p,j in zip(PTS,idx)]; r=((c(P)-UV)/8.).ravel()
        zp=[(Z[j]-PTS[i][2])/PTS[i][3] for j,i in enumerate(first) if isinstance(PTS[i][2],(int,float))]; return np.concatenate([np.nan_to_num(r,nan=1e3),(v[:7]-c0.p)/sg,zp])
    s=least_squares(f,np.concatenate([c0.p,z0]),loss=loss,x_scale='jac'); c=Cam(*s.x[:7]); Z=s.x[7:]
    if verbose:
        print('pose x %.2f y %.2f z %.2f yaw %.3f pitch %.3f roll %.3f f %.1f'%tuple(c.p)); sd=np.sqrt(np.diag(np.linalg.pinv(s.jac.T@s.jac))); print('  sd',np.round(sd[:7],3))
        for p,j in zip(PTS,idx): q=c([[*p[1],Z[j]]])[0]; print('  %-14s z %6.2f ±%.2f  px err %6.1f %6.1f'%(p[0],Z[j],sd[7+j],q[0]-p[4][0],q[1]-p[4][1]))
    return c,Z
if __name__=='__main__':
    c,_=solve(PTS); json.dump(list(c.p),open('/home/user/saintgits-fps/tools/camera.json','w'))
    from wire import draw; draw(c,(2400,700,4300,2400),'/tmp/w1.jpg',1700)

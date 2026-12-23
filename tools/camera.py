# Pinhole camera for the DJI photo (pose from its EXIF/XMP, refined by tools/solve_camera.py) and terrain lookup
import json, math, numpy as np
LAT0,LON0=9.50996,76.55072
T=json.load(open('/home/user/saintgits-fps/assets/terrain.json')); TZ=np.fromfile('/home/user/saintgits-fps/assets/terrain.bin','<i2').reshape(T['h'],T['w'])/100.
def gz(x,y):
    i=min(max(x-T['x0'],0),T['w']-1.001); j=min(max(y-T['y0'],0),T['h']-1.001); a,b=int(i),int(j); s,t=i-a,j-b
    return (TZ[b,a]*(1-s)+TZ[b,a+1]*s)*(1-t)+(TZ[b+1,a]*(1-s)+TZ[b+1,a+1]*s)*t
class Cam:
    def __init__(s,x,y,z,yaw,pitch,roll,f,W=5472,H=3078): s.p=np.array([x,y,z,yaw,pitch,roll,f],float); s.W=W; s.H=H
    def basis(s):
        x,y,z,yw,pt,rl,f=s.p; a,b,c=map(math.radians,(yw,pt,rl))
        F=np.array([math.cos(b)*math.sin(a),math.cos(b)*math.cos(a),math.sin(b)]); R=np.array([math.cos(a),-math.sin(a),0]); U=np.cross(R,F)
        return F,R*math.cos(c)+U*math.sin(c),-R*math.sin(c)+U*math.cos(c)
    def __call__(s,P):
        P=np.atleast_2d(np.array(P,float)); F,R,U=s.basis(); d=P-s.p[:3]; w=d@F; w=np.where(w<1,np.nan,w)
        return np.stack([s.W/2+s.p[6]*(d@R)/w,s.H/2-s.p[6]*(d@U)/w],1)
def dji(): 
    lat=9+30/60+27.3404/3600; lon=76+33/60+8.0706/3600
    return Cam((lon-LON0)*111320*math.cos(math.radians(LAT0)),(lat-LAT0)*110574,120.1-10,-37.2,-28.4,0,8.8/13.2*5472)

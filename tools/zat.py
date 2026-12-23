import sys, json; sys.path.insert(0,'/home/user/saintgits-fps/tools')
from camera import *
C=Cam(*json.load(open('/home/user/saintgits-fps/tools/camera.json')))
def zat(x,y,px,py):
    zs=np.arange(-20,40,.05); q=C(np.stack([np.full(zs.size,x),np.full(zs.size,y),zs],1)); d=np.hypot(q[:,0]-px,q[:,1]-py); i=d.argmin()
    F,R,U=C.basis(); D=(np.array([x,y,zs[i]])-C.p[:3])@F; return zs[i],d[i]/C.p[6]*D
def xy(px,py,z):
    F,R,U=C.basis(); r=F+R*(px-C.W/2)/C.p[6]-U*(py-C.H/2)/C.p[6]; t=(z-C.p[2])/r[2]; return C.p[0]+r[0]*t,C.p[1]+r[1]*t
def p3(a,b): return 450+a/.69767,1450+b/.69767
def p1(a,b): return 2550+a,700+b
def p2(a,b): return 3000+a,1750+b
def p4(a,b): return 3500+a,1050+b
def p5(a,b): return 1550+a,450+b
def fr(ox,oy,a): c,s=math.cos(math.radians(a)),math.sin(math.radians(a)); return lambda u,v:(ox+u*c-v*s,oy+u*s+v*c)
AB,NB,SB=fr(1,-8,13.4),fr(-14.3,56.1,11.2),fr(15.2,-71.1,13.5)
def show(L):
    for n,p,q in L: z,e=zat(*p,*q); print('  %-26s z %6.1f  miss %.1f m'%(n,z,e))
if __name__=='__main__':
    print('sheds'); show([('SHED1 NW eave',(40.5,-151),p3(1030,562)),('SHED1 SW eave',(44.3,-164.8),p3(960,692)),('SHED2 W ridge',(49.7,-177.4),p3(868,738)),('MECH NE eave',(7.2,-157),p3(690,483)),('MECH SE eave',(8.4,-171.5),p3(597,563)),('MECH E ridge',(7.8,-164.2),p3(685,472)),('ELECE NE eave',(38.3,-172.7),p3(818,718)),('ELECE SE eave',(39.6,-185),p3(742,768)),('ELECE E ridge',(38.9,-178.9),p3(812,712)),('ELECE W ridge',(2.1,-182.7),p3(440,562))])
    print('lab'); show([('LAB SE eave',(13.5,-150.9),p3(805,377)),('LAB SW eave',(-23.9,-154.8),p3(480,268)),('LAB SE base',(12.7,-150),p3(828,478)),('LABE2 SE eave',(63.2,-136.9),p3(1385,492)),('LABE2 SW eave',(32.2,-146.5),p3(985,420))])
    print('AB'); f=[(12.2/math.cos(math.radians(22.5))*math.cos(math.radians(a)),12.2/math.cos(math.radians(22.5))*math.sin(math.radians(a))) for a in (-22.5,22.5,-67.5,-112.5)]
    show([('tower eave -22',AB(*f[0]),p1(315,275)),('tower eave -67',AB(*f[2]),p1(208,290)),('tower eave -112',AB(*f[3]),p1(75,272)),('porch ridge E',AB(18.3,0),p1(415,325)),('porch eave SE',AB(19.4,-5.6),p1(388,390)),('porch eave NE',AB(19.4,5.6),p1(430,347)),('porch col base',AB(18.35,-2.35),p1(381,470)),('S roof ridge N',AB(0,-9),p1(155,288))])
    print('NB'); show([('turret eave SE',NB(52.4+8.7/math.cos(math.radians(22.5))*math.cos(math.radians(-67.5)),-8.7),p1(903,170)),('turret eave E',NB(52.4+8.7,-3.6),p1(1000,165)),('porch gable apex',NB(52.4,-12.5),p1(903,240)),('porch base SW',NB(48.45,-11.9),p1(868,345)),('porch base SE',NB(56.3,-11.9),p1(935,357)),('wing eave W',NB(6,-6),p1(468,145)),('wing eave E',NB(45,-6),p1(890,198))])
    print('SB'); show([('turret eave S',SB(52.4-3.6,-8.7),p1(530,748)),('turret eave S2',SB(52.4+3.6,-8.7),p1(613,762)),('turret eave E',SB(52.4+8.7,-3.6),p1(692,745)),('wing eave W',SB(6,-6.8),p5(948,930)),('wing eave E',SB(45,-6.8),p1(525,785)),('base annex SE',SB(61.2,-9.8),p1(690,985)),('base annex SW',SB(46,-9.8),p1(465,980)),('wing base',SB(26,-6),p1(312,905))])

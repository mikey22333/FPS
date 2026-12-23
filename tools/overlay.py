import json, math, sys
from PIL import Image, ImageDraw
L=json.load(open('/tmp/layout.json')); m=json.load(open('/home/user/research/ref/sat.json'))
im=Image.open('/home/user/research/ref/sat_z19.jpg').convert('RGB')
z=m['z'];n=2**z;LAT0,LON0=9.50996,76.55072
X0=((LON0+180)/360*n-m['x0'])*256;Y0=((1-math.asinh(math.tan(math.radians(LAT0)))/math.pi)/2*n-m['y0'])*256;P=3.3958313893668257
KX,KY=0.18,-0.27
def draw(cx,cy,hw,hh,out,W=1500,ground=True,blds=True):
    s=W/(2*hw);H=int(2*hh*s)
    c=im.transform((W,H),Image.EXTENT,(X0+(cx-hw)*P,Y0-(cy+hh)*P,X0+(cx+hw)*P,Y0-(cy-hh)*P),Image.BICUBIC)
    d=ImageDraw.Draw(c,'RGBA')
    def T(p,h=0): return ((p[0]+KX*h-(cx-hw))*s,((cy+hh)-(p[1]+KY*h))*s)
    def poly(p,col,h=0,w=2): d.line([T(q,h) for q in p]+[T(p[0],h)],fill=col,width=w)
    COL={'lawn':(60,255,60,255),'asphalt':(80,160,255,255),'paver':(255,160,0,255),'soil':(255,60,60,255),'dry':(255,230,120,255),'court':(200,120,255,255),'tilec':(255,120,200,255),'rough':(0,120,0,255)}
    if ground:
        for g in L['GROUND']: poly(g['p'],COL[g['k']],0,2)
        for i in range(len(L['ROAD'])-1): d.line([T(L['ROAD'][i]),T(L['ROAD'][i+1])],fill=(0,0,255,255),width=2)
        for r in L['ROWS']: d.line([T(q) for q in r],fill=(255,255,255,255),width=1)
    if blds:
        HT={'RB':17.5,'VB':20,'AK':26,'AUD1':9,'AUD2':9,'ARTS':13,'LHI':15,'LH':11}
        for k,p in L['FP'].items(): poly(p,(255,255,0,255),HT[k])
        RH={'ABN':11.4,'ABS':11.4,'ABPN':11.4,'ABPS':11.4,'PORCH':8,'NBP':11.3,'NBW':10.5,'NB2':10.5,'NBO':12,'NBPOR':8,'SBP':11.3,'SBW':10.5,'SBPOR':8,'WS':7.5,'LAB':10.5,'LABE1':7.5,'LABE2':10,'TALL':19.5,'RED':3.5,'YEL':3.5}
        for k,p in L['RECT'].items(): poly(p,(255,255,0,255),RH.get(k,5.5))
        poly(L['OCT']['T'],(255,255,0,255),15); poly(L['OCT']['NT'],(255,255,0,255),13.4); poly(L['OCT']['ST'],(255,255,0,255),13.4)
        poly(L['CLC'],(255,255,0,255),12.4)
        for g in L['GATEP']:
            x,y=T(g); d.ellipse((x-4,y-4,x+4,y+4),fill=(255,0,255,255))
    c.save(out,quality=90)
if __name__=='__main__':
    draw(5,-5,100,100,'/tmp/ov1.jpg'); draw(20,-140,95,75,'/tmp/ov2.jpg'); draw(135,-30,95,115,'/tmp/ov3.jpg',W=1300)

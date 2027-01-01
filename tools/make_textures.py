# tileable CC0 textures (Poly Haven) -> small, colour-matched JPEGs used by the game. Grey "tint" sets are neutralised so vertex colours decide the hue.
import numpy as np, os, sys
from PIL import Image, ImageFilter
S='/tmp/tex/'; D='/home/user/saintgits-fps/assets/tex/'
def lum(a): return a@np.array([.2126,.7152,.0722])
def load(n,k,sz): return np.asarray(Image.open(f'{S}{n}_{k}.jpg').convert('RGB').resize((sz,sz),Image.LANCZOS),float)/255
def save(a,n,q=80): Image.fromarray((np.clip(a,0,1)*255).astype('u1')).save(D+n+'.jpg',quality=q,optimize=True)
def flat(a,r): # remove large-scale brightness drift so tiling does not show
    L=lum(a); f=np.fft.fft2(L); n=L.shape[0]; k=np.fft.fftfreq(n)*n; m=np.exp(-(k[:,None]**2+k[None,:]**2)/(2*r*r)); m[0,0]=0; low=np.real(np.fft.ifft2(f*m)); return np.clip(a-low[...,None],0,1)
def tone(a,mean,contrast,tint=(1,1,1),sat=1.):
    L=lum(a)[...,None]; g=L+(a-L)*sat; g=(g-lum(g).mean())*contrast; return (mean+g)*np.array(tint)
def go(name,src,mean,contrast,tint=(1,1,1),sat=0.,sz=512,fl=3,nrm=1.,q=80,rough=None):
    d=load(src,'d',sz); d=flat(d,fl) if fl else d; save(tone(d,mean,contrast,tint,sat),name+'_d',q)
    n=load(src,'n',sz)*2-1; n[...,:2]*=nrm; n/=np.linalg.norm(n,axis=2,keepdims=True); save(n*.5+.5,name+'_n',82)
    if rough is False: return  # terrain-only material, constant roughness in the shader
    r=lum(load(src,'r',sz)); r=(r-r.mean())*.8+(rough if rough else r.mean()); Image.fromarray((np.clip(r,0,1)*255).astype('u1')).resize((256,256)).save(D+name+'_r.jpg',quality=78)
go('plaster','painted_plaster_wall',.93,.55,(1,.99,.965),0,512,4,.7,rough=.82)
go('tile','clay_roof_tiles_03',.335,1.0,(1.06,.62,.50),.30,1024,3,1.1,78,rough=.86)
go('metal','box_profile_metal_sheet',.86,.6,(1,1,1),0,512,3,.9,rough=.5)
go('asbestos','asbestos_sheet_02',.44,1.0,(1,.99,.96),.25,512,3,1.,rough=.9)
go('concrete','concrete_pavement',.80,.8,(1,.995,.97),.0,512,3,.7,rough=.72)
go('stone','white_plaster_02',.78,1.5,(1,.98,.94),.1,512,3,1.3,rough=.92)
go('brick','brick_wall_006',.52,.9,(1.,.72,.62),.55,512,3,1.,rough=.9)
go('bark','bark_brown_01',.42,.8,(1,.9,.78),.35,512,3,1.,rough=.95)
go('palmbark','palm_bark',.62,.9,(1,.97,.9),.1,512,3,1.,rough=.9)
# terrain layers, all 512
go('g_lawn','leafy_grass',.42,.75,(.60,1.0,.34),.35,512,3,.9)
go('g_dry','withered_grass',.60,.8,(1.06,.86,.75),.30,512,3,.9)
go('g_soil','red_laterite_soil_stones',.46,1.35,(1.16,.83,.66),.2,512,3,1.2)
go('g_asphalt','asphalt_04',.44,.9,(1,.99,.97),.1,512,3,.8)
go('g_paver','brick_pavement_03',.50,.85,(1.06,.97,.86),.3,512,3,1.)
go('g_grassp','grass_concrete_pavement',.50,.85,(1.02,.97,.84),.5,512,3,1.)
go('g_forest','forrest_ground_01',.30,.95,(.80,1.0,.52),.5,512,3,1.)
go('g_conc','concrete_floor_03',.55,.9,(1,.97,.92),.2,512,3,.8)
# Playground Sand by eye-candy.xyz, CC0: https://polyhaven.com/a/playground_sand
go('g_sand','playground_sand',.675,1.2,(1.115,.965,.68),.18,512,3,.8,86,rough=False)
tot=sum(os.path.getsize(D+f) for f in os.listdir(D)); print(len(os.listdir(D)),'files',round(tot/1e6,2),'MB')
ims=[Image.open(D+f).resize((200,200)) for f in sorted(os.listdir(D)) if f.endswith('_d.jpg')]; w=Image.new('RGB',(200*9,200*((len(ims)+8)//9)))
for i,m in enumerate(ims): w.paste(m,((i%9)*200,(i//9)*200))
w.save('/tmp/texsheet.jpg'); print(sorted(f for f in os.listdir(D) if f.endswith('_d.jpg')))

# College Ground: share of grass and of pale, trodden soil per square metre, read off the calibrated drone photo.
# Output assets/field.bin: header x0,y0,w,h (int16) then w*h grass bytes, w*h pale bytes (rows south to north)
import sys, json, numpy as np, cv2
sys.path.insert(0,'/home/user/saintgits-fps/tools'); from camera import *
C=Cam(*json.load(open('/home/user/saintgits-fps/tools/camera.json'))); im=cv2.imread('/home/user/image-search/saintgits-college-of-engineering-main-ga-1.jpg')
T=np.fromfile('/home/user/saintgits-fps/assets/terrain.bin','<i2').reshape(451,421)/100.
X0,Y0,W,H=138,-124,72,148; s=4
xs=X0+(np.arange(W*s)+.5)/s; ys=Y0+(np.arange(H*s)+.5)/s; X,Y=np.meshgrid(xs,ys); Z=T[np.clip((Y+240).round().astype(int),0,450),np.clip((X+160).round().astype(int),0,420)]
q=C(np.stack([X.ravel(),Y.ravel(),Z.ravel()],1)); u=q[:,0].reshape(X.shape); v=q[:,1].reshape(X.shape); ok=(u>4)&(u<5468)&(v>4)&(v<3074)
o=cv2.remap(im,u.astype(np.float32),v.astype(np.float32),cv2.INTER_LINEAR).astype(np.float32); B,G,R=[cv2.GaussianBlur(o[:,:,k],(0,0),1.5) for k in range(3)]; L=(R+G+B)/3; g=(G-R)/L; sat=(R-B)/L
if __name__=='__main__' and len(sys.argv)>1:
    for n,x,y in [('grass',150,-70),('grass2',190,-30),('grass3',152,-45),('earth',160,-55),('earth2',196,-50),('pale',177,-45),('pale2',178,-3),('pale3',150,-105),('mid',165,-90),('sand',151,-28)]:
        i,j=int((x-X0)*s),int((y-Y0)*s); w=6; print(n,'RGB',[round(float(k[j-w:j+w,i-w:i+w].mean())) for k in (R,G,B)],'g %.3f sat %.3f L %.0f'%(g[j-w:j+w,i-w:i+w].mean(),sat[j-w:j+w,i-w:i+w].mean(),L[j-w:j+w,i-w:i+w].mean()))
    sys.exit()
gr=np.clip((g+.175)/.15,0,1)*np.clip((152-L)/22,0,1); pa=np.clip((L-128)/45,0,1)*np.clip((.52-sat)/.25,0,1)*(1-gr)
def cell(a,fill):
    a=np.where(ok,a,np.nan).reshape(H,s,W,s); m=np.nanmean(a,axis=(1,3)); bad=np.isnan(m); f=m.copy(); f[bad]=np.nanmean(m)
    w=cv2.GaussianBlur((~bad).astype(np.float32),(0,0),9); b=cv2.GaussianBlur(np.where(bad,0,m).astype(np.float32),(0,0),9)/np.maximum(w,.02); f[bad]=(b*np.clip(w*4,0,1)+fill*(1-np.clip(w*4,0,1)))[bad]; return f
import warnings; warnings.simplefilter('ignore'); gr,pa=cell(gr,.55),cell(pa,.15)
out=np.array([X0,Y0,W,H],'<i2').tobytes()+(np.clip(gr,0,1)*255).astype(np.uint8).tobytes()+(np.clip(pa,0,1)*255).astype(np.uint8).tobytes(); open('/home/user/saintgits-fps/assets/field.bin','wb').write(out); print('field.bin',len(out),'grass %.2f pale %.2f'%(gr.mean(),pa.mean()))
v=np.dstack([pa*200+40,gr*200+40,(1-gr)*180+40]).astype(np.uint8)[::-1]; cv2.imwrite('/var/tmp/sg/shots/field.png',cv2.resize(v,None,fx=5,fy=5,interpolation=cv2.INTER_NEAREST))

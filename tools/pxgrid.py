import sys; from PIL import Image, ImageDraw
def crop(src,x0,y0,x1,y1,out,W=1500,step=100):
    im=Image.open(src).convert('RGB').crop((x0,y0,x1,y1)); s=W/(x1-x0); im=im.resize((W,int((y1-y0)*s)),Image.LANCZOS); d=ImageDraw.Draw(im,'RGBA')
    for x in range((x0//step+1)*step,x1,step): d.line([((x-x0)*s,0),((x-x0)*s,im.height)],fill=(255,255,0,70)); d.text(((x-x0)*s+2,1),str(x),fill=(255,255,0,255))
    for y in range((y0//step+1)*step,y1,step): d.line([(0,(y-y0)*s),(W,(y-y0)*s)],fill=(255,255,0,70)); d.text((2,(y-y0)*s+1),str(y),fill=(255,255,0,255))
    im.save(out,quality=90)
if __name__=='__main__':
    a=sys.argv; crop(a[1],*map(int,a[2:6]),a[6],int(a[7]) if len(a)>7 else 1500,int(a[8]) if len(a)>8 else 100)

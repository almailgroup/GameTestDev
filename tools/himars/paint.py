"""The HIMARS in desert paint: its own picture without the crosses (the model's fourth), the woodland colours turned to two sands and a tan,
the rivets, panel lines and wear kept, the tyres, the lamps and what was never painted left dark.
    python3 tools/himars/paint.py <folder with t3.png>   writes desert.png and orm.png there
"""
import sys
import numpy as np
from PIL import Image, ImageFilter
D=sys.argv[1].rstrip('/')+'/'
im=Image.open(D+'t3.png').convert('RGB'); a=np.asarray(im).astype(np.float32)/255
H,W=a.shape[:2]; R,G,B=a[...,0],a[...,1],a[...,2]; L=a.max(2)
def gb(x,r):
    # box blur three times
    for _ in range(3):
        n=int(r)*2+1
        for ax in (0,1):
            p=np.concatenate([np.repeat(np.take(x,[0],ax),n//2+1,ax),x,np.repeat(np.take(x,[-1],ax),n//2,ax)],ax); c=np.cumsum(p,ax,dtype=np.float64)
            x=((np.take(c,range(n,c.shape[ax]),ax)-np.take(c,range(0,c.shape[ax]-n),ax))/n).astype(np.float32)
    return x
# what stays as it is: tyre (tread, wall), lamps, and what was never painted (very dark: hollows, rubber, engine)
s=2048/1932; keep=np.zeros((H,W),bool)
yy,xx=np.mgrid[0:H,0:W]
keep|=(xx>1422*s)&(xx<1545*s)&(yy>975*s)&(yy<1422*s)
d=np.hypot(xx-1375*s,yy-1575*s); keep|=(d<163*s)&(d>84*s)
sat=(L-a.min(2))/np.maximum(L,1e-3); lamp=(L>.35)&(sat>.55); lamp=gb(lamp.astype(np.float32),3)>.05
# the old paints: green (1), black (.45), brown: their own brightness taken out, so what's left is the wear, the panel lines and the shade
rough=gb(L,1); brown=np.clip((R-G)*22-.25,0,1)
# shade: how dark it is against the paint it's in
paint=np.where(brown>.4,.19,np.where((G-B)>.012,.165,.094)); paint=gb(paint.astype(np.float32),2)
shade=np.clip(rough/paint,0,1.9); shade=shade**.62
fine=np.clip(L-gb(L,2),-.06,.06)
SAND=np.array([.735,.622,.455]); TAN=np.array([.60,.475,.325]); PALE=np.array([.80,.70,.545])
# two sands in big soft-edged patches, after the old pattern
g=gb(((G-B)>.012).astype(np.float32)*(brown<.4),3); b=gb(brown,3)
col=SAND*(1-b[...,None])*(1-g[...,None])+PALE*g[...,None]*(1-b[...,None])+TAN*b[...,None]
rng=np.random.default_rng(7)
def noise(n):
    q=rng.random((n,n)).astype(np.float32); return np.asarray(Image.fromarray(q).resize((W,H),Image.BICUBIC))
dust=noise(9)*.5+noise(27)*.3+noise(90)*.2; grain=noise(1024)-.5
# never painted: nearly black over some breadth
hollow=np.clip((.045-gb(L,5))/.03,0,1)
o=col*(.42+.58*np.minimum(shade,1.25))[...,None]*(1+.035*grain[...,None])+fine[...,None]*1.6
o=o*(1-.14*np.clip(dust-.5,0,1)[...,None]*2)+np.array([.76,.66,.50])*(.14*np.clip(dust-.5,0,1)[...,None]*2)
# streaks and bare edges
o=np.clip(o,0,1); dark=np.clip(a*1.9+np.array([.035,.031,.025]),0,1)
o=o*(1-hollow[...,None])+dark*hollow[...,None]
tyre=np.clip(a*.62+np.array([.085,.074,.058]),0,1); o=np.where(keep[...,None],tyre,o); o=np.where(lamp[...,None],a,o)
Image.fromarray((np.clip(o,0,1)*255+.5).astype(np.uint8)).save(D+'desert.png')
r=np.where(keep,.93,np.where(lamp,.25,.78+.08*(1-np.clip(shade,0,1))))
Image.fromarray((np.dstack([np.ones_like(r),r,np.zeros_like(r)])*255).astype(np.uint8)).resize((1024,1024)).save(D+'orm.png')

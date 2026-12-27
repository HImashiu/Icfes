# What a phone does to the light: exposure, glow of the lens, sharpening, noise in the dark, its contrast curve
import OpenEXR,numpy as np,sys
from PIL import Image
from scipy.ndimage import gaussian_filter as G, zoom
def lee(f):
    c=OpenEXR.File(f).channels(); k=[x for x in c if x in('RGB','RGBA')]; 
    return c[k[0]].pixels[...,:3].astype(np.float32) if k else np.stack([c[x].pixels for x in 'RGB'],-1).astype(np.float32)
def tele(x,ev=1.,noise=.018,seed=1):
    h,w=x.shape[:2]; q=w/1080; rng=np.random.default_rng(seed); x=np.minimum(x,30)*ev
    for s,a in ((6,.03),(28,.03),(110,.035)): x=x+a*G(np.minimum(x,6),(s*q,s*q,0))
    x=np.maximum(x+(x-G(x,(1.6*q,1.6*q,0)))*.5,0)
    yy,xx=np.mgrid[0:h,0:w]; r2=((xx-w/2)/h)**2+((yy-h/2)/h)**2; x=x*(1-.55*r2)[...,None]
    L=x.mean(-1,keepdims=True); n=rng.normal(size=(h,w,1))*.7+G(rng.normal(size=(h,w,3)),(.9,.9,0))*2.2; x=np.maximum(x+n*noise*np.sqrt(L+.0006),0)
    a=x*.62; a=(a*(2.51*a+.03))/(a*(2.43*a+.59)+.14); a=np.clip(a,0,1)**(1/2.2); g=a@np.array([.3,.59,.11],np.float32); a=g[...,None]+(a-g[...,None])*1.18; a=a*.965+.028
    return (np.clip(a,0,1)*255+.5).astype(np.uint8)
if __name__=='__main__':
    for f in sys.argv[2:]: Image.fromarray(tele(lee(f+'.exr'),float(sys.argv[1]))).save(f+'.png')

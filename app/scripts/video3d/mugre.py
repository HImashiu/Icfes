# Dust and fingerprints, all from real photographs: the glass (mugre.png), the laptop's body and keys (cuerpo.png)
# and the phone's own lens (lente.png). Red = dust, green = fingers
import os,numpy as np
from PIL import Image,ImageOps
from scipy.ndimage import gaussian_filter as G
Image.MAX_IMAGE_PIXELS=None; T=os.environ['S']+'/tex/'; r=np.random.default_rng(5)
def glass(n,w,h,flip=False,rot=0,k=1):   # a photo of dirty glass; the slow light of the photo is taken out, only the dirt stays
    m=Image.open(T+f'glass/Glass Texture_{n:02d}.jpg').convert('L'); m=ImageOps.mirror(m) if flip else m; m=m.rotate(rot,expand=True) if rot else m
    
    if k>1:   # the photo is a close-up: tiled k times so that its specks have their real size
        t=ImageOps.fit(m,(w//k,h//k),Image.LANCZOS); m=Image.new('L',(w//k*k,h//k*k))
        for i in range(k):
            for j in range(k): q=ImageOps.mirror(t) if i%2 else t; m.paste(ImageOps.flip(q) if j%2 else q,(i*(w//k),j*(h//k)))
        m=m.resize((w,h))
    m=ImageOps.fit(m,(w,h),Image.LANCZOS); a=np.asarray(m,np.float32)/255; b=Image.fromarray(G(np.asarray(m.resize((w//16,h//16),Image.BOX),np.float32)/255,w/960)).resize((w,h),Image.BILINEAR); a=a-np.asarray(b); return np.clip(a/np.percentile(a[::4,::4],99.9),0,1)
def prints(w,h,mm,L):   # real fingerprints, about 27 mm of finger in each photo
    g=np.zeros((h,w),np.float32)
    for n,x,y,a,k in L:
        s=int(27*mm); m=Image.open(T+f'ninja/fp/{n}.jpg').convert('L').resize((s,s),Image.LANCZOS).rotate(a,Image.BICUBIC); q=np.asarray(m,np.float32)/255; q=np.clip((q-.04)/.7,0,1)*k; X,Y=int(x*w-s/2),int(y*h-s/2); x0,y0,x1,y1=max(X,0),max(Y,0),min(X+s,w),min(Y+s,h); g[y0:y1,x0:x1]=np.maximum(g[y0:y1,x0:x1],q[y0-Y:y1-Y,x0-X:x1-X])
    return g
def save(name,d,g): Image.fromarray((np.stack([np.clip(d,0,1),np.clip(g,0,1),0*d],-1)*255).astype(np.uint8)).save(name)
W,H=3072,1914; mm=W/349
d=np.maximum(glass(22,W,H,k=2),glass(2,W,H,True)*.25); d=np.clip((d-.10)/.9,0,1)
save('mugre.png',d,np.maximum(prints(W,H,mm,[(4,.79,.30,15,.8),(31,.835,.37,-10,.6),(24,.15,.70,40,.8),(9,.52,.10,-25,.6),(48,.93,.78,20,.7),(6,.36,.955,5,.6),(20,.62,.60,-30,.45)]),np.clip(glass(2,W,H)-.12,0,1)*.35))
# the body, seen from above: 540 x 370 mm
W,H=7560,5180; mm=W/540
d=np.maximum(glass(22,W,H,True,k=4),glass(16,W,H,k=3)*.6); d=np.clip((d-.08)/.9,0,1)
L=[(int(n),x,y,int(a),k) for n,x,y,a,k in [(3,.42,.70,20,.8),(11,.50,.73,-35,.7),(21,.56,.68,60,.8),(36,.47,.81,10,.6),(13,.27,.72,15,.6),(29,.73,.74,-20,.7),(52,.66,.83,40,.5),(40,.30,.84,-60,.6),(27,.80,.66,80,.6),(33,.20,.62,0,.5)]]
for i in range(26): L.append((int(r.integers(1,53)),r.uniform(.24,.76),r.uniform(.30,.58),int(r.integers(0,360)),float(r.uniform(.4,.8))))   # on the keys
save('cuerpo.png',d,np.maximum(prints(W,H,mm,L),np.clip(glass(9,W,H)-.15,0,1)*.4))
m=np.asarray(ImageOps.fit(Image.open(T+'glass/Glass Texture_07.jpg').convert('L'),(540,960),Image.LANCZOS),np.float32); m=G(m,42); m=m/G(m,200); m=(m-np.percentile(m,2))/(np.percentile(m,99)-np.percentile(m,2)); Image.fromarray((np.clip(m,0,1)*255).astype(np.uint8)).save('lente.png'); print('ok')

# Dust resting on the keys, from photos of real dust: pinpoint specks and tiny curly fibres at their real size. Subtle: a used laptop, not a dirty one.
import os,numpy as np
from PIL import Image,ImageOps
from scipy.ndimage import gaussian_filter as G
Image.MAX_IMAGE_PIXELS=None; S=os.environ['S']; D=S+'/real/'; R=16; w,h=int(277*R),int(112.8*R); r=np.random.default_rng(8)   # 16 pixels per mm
def capa(n,esc,rot,lo,hi):   # one photo, shrunk to life size, mirrored and turned so that it never repeats in view; only what stands out stays
    m=Image.open(f'{S}/tex/glass/Glass Texture_{n:02d}.jpg').convert('L'); m=m.resize((int(m.width*esc),int(m.height*esc)),Image.LANCZOS); o=Image.new('L',(w,h)); k=0; y=0
    while y<h:
        x=-int(r.integers(0,m.width//2))
        while x<w:
            q=[m,ImageOps.mirror(m),ImageOps.flip(m),m.rotate(180)][k%4]; o.paste(q,(x,y)); x+=q.width; k+=1
        y+=m.height
    a=np.asarray(o,np.float32); a=a-G(a,14); s=np.percentile(a[::3,::3],[lo,hi]); return np.clip((a-s[0])/(s[1]-s[0]),0,1)
P=np.maximum(capa(18,.20,0,99.25,99.95)*.85,capa(19,.21,0,99.35,99.96)*.65)
# fibres: only the thin, curved pieces found in the photos, each one dropped somewhere at its real size (under 1 mm)
from scipy.ndimage import label,find_objects
piezas=[]
for f,e in (('Glass Texture_22',.5),('Glass Texture_21',.45),('HD Glass Texture_06',.6),('HD Glass Texture_03',.6),('HD Glass Texture_02',.6),('Glass Texture_10',.4),('HD Glass Texture_17',.6),('Glass Texture_03',.5)):
    m=Image.open(f'{S}/tex/glass/{f}.jpg').convert('L'); a=np.asarray(m.resize((int(m.width*e),int(m.height*e)),Image.LANCZOS),np.float32); a=a-G(a,10); L,_=label(a>np.percentile(a[::3,::3],98.3),np.ones((3,3)))
    for k,o in enumerate(find_objects(L)):
        q=L[o]==k+1; H,W=q.shape; di=np.hypot(H,W)
        if 14<di<34 and q.sum()/di<3.0 and q.sum()/(H*W)<.30 and min(H,W)>6: b=np.where(q,a[o],0); piezas.append(b/b.max())
print('fibres found',len(piezas)); F=np.zeros((h,w),np.float32)
for _ in range(300):
    b=piezas[r.integers(len(piezas))]; e=r.uniform(.3,.55); m=Image.fromarray((b*255).astype(np.uint8)); m=ImageOps.expand(m,8).rotate(r.uniform(0,360),Image.BICUBIC,expand=True); m=m.resize((max(4,int(m.width*e)),max(4,int(m.height*e))),Image.LANCZOS); b=np.asarray(m,np.float32)/255; y,x=int(r.integers(0,h-b.shape[0])),int(r.integers(0,w-b.shape[1])); F[y:y+b.shape[0],x:x+b.shape[1]]=np.maximum(F[y:y+b.shape[0],x:x+b.shape[1]],b*r.uniform(.7,1.3))
# never even: some keys were just touched, others were not
z=G(r.standard_normal((h//16+1,w//16+1)),16); z=(z-z.min())/np.ptp(z); z=np.asarray(Image.fromarray(z.astype(np.float32)).resize((w,h),Image.BICUBIC)); a=np.maximum(P*np.clip(1.7*z-.15,.12,1),F*np.clip(.5+z,0,1))
t=np.asarray(Image.open(D+'llaves.png').resize((w,h)),np.float32)/255; a=a*(.10+.90*t)
# the phone focuses on the screen: dust this small is never sharp, only a faint soft touch of light
f=float(os.environ.get('SUAVE','1.7')); a=G(a,f)*.8+G(a,f*2)*.5; a=a/np.percentile(a[a>.004],99.6)
Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).save(D+'polvo.png'); print('covered',(a>.25).mean().round(4))

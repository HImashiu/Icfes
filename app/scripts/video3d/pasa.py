import sys,json,numpy as np,OpenEXR,os
from tele import lee
from scipy.ndimage import minimum_filter   # the edge of the lid takes a bit of background with it, so it moves without steps
info=json.load(open("cams.json")); out={}
for n in sys.argv[1:]:
    k=n.split('_')[0]; x=lee(n+'.exr'); h,w=x.shape[:2]; a=np.ones((h,w,4),np.float16); a[...,:3]=np.minimum(x,60); a[::-1].tofile(n+'.bin')
    P=OpenEXR.File(k+'_z.exr'); z=None
    for p in P.parts:
        for c,v in p.channels.items():
            if 'epth' in c or c.endswith('.Z') or c=='Z' or c.endswith('Depth.V'): z=v.pixels
    if z is None: print([list(p.channels) for p in P.parts])
    z=z if z.ndim==2 else z[...,0]; z=np.minimum(z,3)[::-1][1::3,1::3].astype(np.float32); m=minimum_filter(z,9); z=np.where(z-m>.06,m,z); z.tofile(k+'_z.bin'); out[k]={**info[k],'w':w,'h':h,'zw':z.shape[1],'zh':z.shape[0]}; print(n,w,h,z.shape,z.min(),z.max())
old=json.load(open('tomas.json')) if os.path.exists('tomas.json') else {}; json.dump({**old,**out},open('tomas.json','w'))

# The route is ours; the hand is real. From a phone recorded with a camera tracker app (track.json) come only the shake,
# the small corrections and the way a push speeds up and settles, never the places it went.
import json,sys,numpy as np
from scipy.ndimage import gaussian_filter1d as G
from scipy.spatial.transform import Rotation as R, Slerp
import os; MEME=os.environ.get('PLAN')=='meme'; g={'dur':26} if MEME else json.load(open('guion.json')); j=json.load(open(sys.argv[1])); f=np.array(j['frames'],float); T=f[:,0]/1000; T-=T[0]; dt=1/120; t=np.arange(0,T[-1],dt); p=np.stack([np.interp(t,T,f[:,2+k]) for k in range(3)],1); r=Slerp(T,R.from_quat(f[:,5:9]))(t)
# 1. the shake, in the phone's own axes: what is left after taking the route away
s=G(p,48,axis=0); dp=np.einsum('nji,nj->ni',r.as_matrix(),p-s); q=r.as_quat(); q*=np.sign((q*q[:1]).sum(1))[:,None]; q0=G(q,75,axis=0); dr=(R.from_quat(q0).inv()*r).as_rotvec(); e=np.clip(np.minimum(t,t[-1]-t)/.3,0,1)[:,None]; dp*=e*.8; dr*=e*.85
print('shake mm',(dp.std(0)*1000).round(2),'degrees',np.degrees(dr.std(0)).round(2))
N=int(g['dur']/dt)+2; n=len(t); ix=np.abs((np.arange(N)+int(.2/dt))%(2*n-2)-(n-1)); ix=n-1-ix; dp,dr=dp[ix],dr[ix]      # longer than the recording: there and back
# 2. how the hand pushes: the recorded advance, from rest to rest
a=s[:,2]; i0,i1=int(1.5/dt),int(3.5/dt); c=np.clip((a[i0]-a[i0:i1])/(a[i0]-a[i1]),0,None); c=np.maximum.accumulate(c)/c.max(); empuje=lambda x:np.interp(np.clip(x,0,1),np.linspace(0,1,len(c)),c)
suave=lambda x:(lambda x:x*x*x*(x*(6*x-15)+10))(np.clip(x,0,1))
# 3. the route: [start, seconds, curve, eye, where it looks, tilt]
W=[([.03,-.305,.362],[.006,.10,.10],.03),(0,3.2,suave,[.024,-.288,.352],[.004,.10,.102],.02),(2.3,2.2,empuje,[-.022,-.125,.280],[-.018,.16,.126],-.03),(4.6,3.4,suave,[-.044,-.108,.262],[-.054,.16,.116],-.045),(7.7,2.0,suave,[-.036,-.088,.246],[-.046,.16,.106],-.03),
   (10.5,2.6,suave,[-.030,-.100,.254],[-.036,.16,.112],-.015),(13.2,2.5,empuje,[.040,-.235,.330],[.010,.11,.098],.05),(15.2,3.7,suave,[.058,-.290,.352],[.014,.10,.10],.07)]
if MEME:   # someone showing you the screen: almost still, the screen in the lower half, black above for the sentence
    W=[([.030,-.300,.345],[.022,.10,.146],.02),(1.,6,suave,[-.004,-.262,.330],[.010,.10,.143],-.015),(7.5,6,suave,[.040,-.285,.338],[.030,.10,.147],.03),(14,5.5,suave,[.004,-.250,.322],[.018,.10,.141],-.02),(20,5.5,suave,[.030,-.292,.342],[.022,.10,.146],.02)]
tt=np.arange(N)*dt; E,A,L=[np.repeat(np.atleast_2d(np.array(v,float)),N,0) for v in W[0]]; L=L[:,0]; last=W[0]
for t0,d,k,*to in W[1:]:
    m=G(k((tt-t0)/d),14); E+=m[:,None]*(np.array(to[0])-last[0]); A+=m[:,None]*(np.array(to[1])-last[1]); L=L+m*(to[2]-last[2]); last=to
z=E-A; z/=np.linalg.norm(z,axis=1)[:,None]; x=np.cross([0,0,1],z); x/=np.linalg.norm(x,axis=1)[:,None]; y=np.cross(z,x); O=R.from_matrix(np.stack([x,y,z],2))*R.from_euler('z',L[:,None]); P=E+O.apply(dp); O=O*R.from_rotvec(dr)
def M(p,r): m=np.eye(4); m[:3,:3]=r.as_matrix(); m[:3,3]=p; return m
json.dump([[round(float(v),6) for v in M(P[i],O[i]).T.ravel()] for i in range(N)],open('mano-meme.json' if MEME else 'mano.json','w'))
if MEME: sys.exit()   # the photos already taken are enough
# the places to photograph: far enough apart to see behind things, near enough to blend
D=lambda a:np.linalg.norm(P[::4]-P[a],axis=1)+.12*(O[a].inv()*O[::4]).magnitude()
c=[0]; d=D(0)
while len(c)<int(sys.argv[2]): k=int(d.argmax())*4; c.append(k); d=np.minimum(d,D(k))
json.dump({'fov':68,'k':[M(P[i],O[i]).tolist() for i in c]},open('camino.json','w')); print('farthest from a photo',d.max().round(3),'photos at',[round(i*dt,1) for i in c])

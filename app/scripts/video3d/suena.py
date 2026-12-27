import json,numpy as np,soundfile as sf
from scipy.signal import butter,sosfilt,resample_poly,fftconvolve
g=json.load(open('guion.json')); R=48000; N=int(g['dur']*R); rng=np.random.default_rng(4); o=np.zeros(N)
f=lambda x,a,b,t='band':sosfilt(butter(2,(a,b) if t=='band' else a,t,fs=R,output='sos'),x)
def put(x,t,k=1): i=int(t*R); n=min(len(x),N-i); o[i:i+n]+=x[:n]*k
# the voice, as heard in a small room
ir=rng.normal(size=int(.22*R))*np.exp(-np.arange(int(.22*R))/R/.045); ir=f(ir,250,5000); ir/=np.sqrt((ir**2).sum())
for t,i in g['voz']:
    a,sr=sf.read(f'../voz/d{i}.wav'); a=resample_poly(a,R//1000,sr//1000); a=f(a,90,9500); w=fftconvolve(a,ir)*.13; w[:len(a)]+=a; put(w/np.abs(w).max(),t,.8)
click=lambda:f(rng.normal(size=int(.012*R))*np.exp(-np.arange(int(.012*R))/R/.0016),1200,6500)
c=click(); c/=np.abs(c).max(); put(c,g['click'],.34); put(c,g['click']+.085,.2)
tk=np.sin(2*np.pi*1150*np.arange(int(.05*R))/R)*np.exp(-np.arange(int(.05*R))/R/.009)
for x in g['text']:
    if x['s'] in '321': put(tk,x['t'],.16)
b=f(np.cumsum(rng.normal(size=N)),60,900); o+=b/np.abs(b).max()*.012; o+=f(rng.normal(size=N),300,6000)*.0014
o=np.tanh(o*1.15)*.9; sf.write('audio.wav',o,R); print(len(o)/R,np.abs(o).max())

import numpy as np,soundfile as sf
from kokoro_onnx import Kokoro
from scipy.signal import resample_poly
from faster_whisper import WhisperModel
import os; S=os.environ['S']+'/voz/'; k=Kokoro(S+'kokoro.onnx',S+'voces.npz'); m=WhisperModel('small',device='cpu',compute_type='int8',cpu_threads=2)
V={'0a':'Esta pregunta del íkfes parece fácil.','0b':'Esta pregunta del ík fes parece fácil.','0c':'Esta pregunta del ícfes, parece fácil.','3a':'La respuesta es la bé. El frío no entra a tu mano. El calor de tu mano se va para el hielo.','4a':'Hay más preguntas así, en cóndor íkfes, punto com.','4b':'Hay más preguntas así en cóndor. Sin crear cuenta.'}
for i,t in V.items():
    a,sr=k.create(t,voice='em_alex',speed=1.1,lang='es-419'); j=np.where(np.abs(a)>.01)[0]; a=a[max(j[0]-400,0):j[-1]+1600]; sf.write(S+f'v{i}.wav',a,sr)
    print(i,round(len(a)/sr,2),' '.join(s.text for s in m.transcribe(resample_poly(a,2,3).astype(np.float32),language='es')[0]),'|',k.tokenizer.phonemize(t,'es-419'),flush=True)

import json,sys,os,subprocess
from concurrent.futures import ThreadPoolExecutor as T
def g(u,o=None):
    os.makedirs(os.path.dirname(o) or '.',exist_ok=True) if o else None
    r=subprocess.run(['curl','-s','-m','60','-A','Mozilla/5.0',u]+(['-o',o] if o else []),capture_output=True); return r.stdout
L=[]
for n in 'desk_lamp_arm_01 binder_notebook decorative_book_set_01 stationery_supplies office_notepads potted_plant_04 alarm_clock_01'.split():
    f=json.loads(g('https://api.polyhaven.com/files/'+n)); f=f.get('gltf') or f['blend']; f=f.get('1k') or f[sorted(f)[0]]; e='gltf' if 'gltf' in f else 'blend'; f=f[e]; print(n,e,f['size']); L.append((f['url'],f'{n}/{n}.{e}'))
    for k,v in f.get('include',{}).items():
        assert '..' not in k; L.append((v['url'],f'{n}/{k}'))
f=json.loads(g('https://api.polyhaven.com/files/walnut_veneer')); L.append((f['Diffuse']['2k']['jpg']['url'],'walnut.jpg'))
f=json.loads(g('https://api.polyhaven.com/files/painted_plaster_wall')); L.append((f['Diffuse']['1k']['jpg']['url'],'plaster.jpg'))
with T(8) as p: list(p.map(lambda a:g(*a),L))
print(len(L),sum(os.path.getsize(o) for _,o in L)//1000000,'MB')

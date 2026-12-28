# Turns the desk into what a student films at night: the screen is the only light, a dark used laptop with its keys lit, a bare wall
import json,bpy,os,math,random
from mathutils import Vector,Matrix
D=os.environ['S']+'/real/'; bpy.ops.wm.open_mainfile(filepath=D+'escena.blend'); sc=bpy.context.scene; KL=float(os.environ.get('KL','.55'))
keep=('Object_','desk','potted_plant','alarm_clock','houd_','minute_','second_','binder','stationery_supplies_pen','office_notepads')
for o in list(sc.objects):
    if o.type in('MESH','LIGHT','EMPTY') and not (o.type=='MESH' and o.name.startswith(keep) and not o.name.startswith('desk_lamp')): bpy.data.objects.remove(o)
DESK=True
def P(m): return [x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'][0]
def tune(n,col,met,rough):
    m=bpy.data.materials[n]; b=P(m)
    for k in('Base Color','Metallic'): 
        for l in list(b.inputs[k].links): m.node_tree.links.remove(l)
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Metallic'].default_value=met
    if rough is not None:
        for l in list(b.inputs['Roughness'].links): m.node_tree.links.remove(l)
        b.inputs['Roughness'].default_value=rough
    return m,b
# every surface comes from a photo or a scan. The dirt map lies on the laptop as seen from above (540 x 370 mm)
T=os.environ['S']+'/tex/'
def img(nt,f,vec,data=True,ext='EXTEND'):
    i=nt.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(f,check_existing=True); i.extension=ext
    if data: i.image.colorspace_settings.name='Non-Color'
    nt.links.new(vec,i.inputs[0]); return i.outputs[0]
def place(nt,ax,scale,loc=(0,0)):   # world metres -> photo
    g=nt.nodes.new('ShaderNodeNewGeometry'); s=nt.nodes.new('ShaderNodeSeparateXYZ'); c=nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(g.outputs['Position'],s.inputs[0])
    for k in(0,1):
        m=nt.nodes.new('ShaderNodeMath'); m.operation='MULTIPLY_ADD'; m.inputs[1].default_value=scale[k]; m.inputs[2].default_value=loc[k]; nt.links.new(s.outputs[ax[k]],m.inputs[0]); nt.links.new(m.outputs[0],c.inputs[k])
    return c.outputs[0]
def used(m,col,rough,dust=(.10,.098,.092),kd=.75,oil=.22):   # photographed dust lightens and dulls, fingers polish
    nt=m.node_tree; b=P(m); L=nt.links.new; s=nt.nodes.new('ShaderNodeSeparateColor'); L(img(nt,D+'cuerpo.png',place(nt,(0,1),(1/.54,1/.37),(.5,.25/.37))),s.inputs[0])
    k=nt.nodes.new('ShaderNodeMath'); k.operation='MULTIPLY'; k.inputs[1].default_value=kd; L(s.outputs[0],k.inputs[0])
    c=nt.nodes.new('ShaderNodeMix'); c.data_type='RGBA'; c.inputs[6].default_value=(*col,1); c.inputs[7].default_value=(*dust,1); L(k.outputs[0],c.inputs[0]); L(c.outputs[2],b.inputs['Base Color'])
    a=nt.nodes.new('ShaderNodeMix'); a.inputs[2].default_value=rough; a.inputs[3].default_value=oil; L(s.outputs[1],a.inputs[0]); e=nt.nodes.new('ShaderNodeMix'); e.inputs[3].default_value=.9; L(a.outputs[0],e.inputs[2]); L(k.outputs[0],e.inputs[0]); L(e.outputs[0],b.inputs['Roughness'])
m,b=tune('Material.003',(.013,.0135,.015),.3,.46); used(m,(.013,.0135,.015),.46)
def grain(m,mm,k):   # the tiny bumps of moulded plastic: a scanned stippled wall, shrunk (Poly Haven, CC0); only on faces that look up
    nt=m.node_tree; b=P(m); L=nt.links.new; n=nt.nodes.new('ShaderNodeNormalMap'); n.space='WORLD'; L(img(nt,T+'painted_plaster_wall_nor_gl.jpg',place(nt,(0,1),(1000/mm,1000/mm)),ext='REPEAT'),n.inputs['Color'])
    g=nt.nodes.new('ShaderNodeNewGeometry'); s=nt.nodes.new('ShaderNodeSeparateXYZ'); L(g.outputs['Normal'],s.inputs[0]); r=nt.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value=.8; r.inputs[2].default_value=.97; r.inputs[4].default_value=k; L(s.outputs[2],r.inputs[0]); L(r.outputs[0],n.inputs['Strength']); L(n.outputs[0],b.inputs['Normal'])
m,b=tune('Material.004',(.011,.011,.0125),0,.5); used(m,(.0042,.0042,.0048),.60,dust=(.10,.098,.092),kd=.9,oil=.24); b.inputs['Specular IOR Level'].default_value=.30; grain(m,float(os.environ.get('MM','38')),float(os.environ.get('GR','1.7')))
# the light under the keys: it comes through the letters and leaks around the edges
m,b=tune('Material.002',(.8,.81,.84),0,.6); b.inputs['Emission Color'].default_value=(.86,.94,1,1); b.inputs['Emission Strength'].default_value=KL
# real keys stand up from the case: this model has them almost flush, so they are raised, letters included
for o in sc.objects:
    if o.type=='MESH' and any(m and m.name in('Material.004','Material.002') for m in o.data.materials):
        M=o.matrix_world; I=M.inverted()
        for v in o.data.vertices:
            w=M@v.co
            if w.z>.0126: w.z=.0126+(w.z-.0126)*float(os.environ.get('ALTO','2.3')); v.co=I@w
# where the light gets out: a thin line hugging each key, measured from the keys themselves, uneven like the real thing
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import distance_transform_edt,gaussian_filter
X0,Y0,X1,Y1,R=-.1385,-.0162,.1385,.0966,12000; w,h=int((X1-X0)*R),int((Y1-Y0)*R); im=Image.new('L',(w,h)); dr=ImageDraw.Draw(im)
for o in sc.objects:
    if o.type=='MESH' and any(m and m.name=='Material.004' for m in o.data.materials):
        V=[o.matrix_world@v.co for v in o.data.vertices]
        for f in o.data.polygons:
            p=[V[i] for i in f.vertices]
            if max(q.z for q in p)>.0131: dr.polygon([((q.x-X0)*R,(Y1-q.y)*R) for q in p],fill=255)
im.resize((w//2,h//2)).save(D+'llaves.png')   # where the keys are, for polvo.py
d=distance_transform_edt(np.asarray(im)<128)/R*1000   # mm to the nearest key
u=np.asarray(Image.open(sorted(__import__('glob').glob(T+'glass/*16.jpg'))[0]).convert('L').resize((w//8,h//8)),np.float32); u=gaussian_filter(u,5); u=(u-u.min())/(np.ptp(u)+1e-6); u=np.asarray(Image.fromarray(u).resize((w,h),Image.BICUBIC))
E=(np.exp(-d/.26)*.92+np.exp(-d/1.1)*.10)*(.12+1.25*u)*(d<4); Image.fromarray((np.clip(E,0,1)*255).astype(np.uint8)).save(D+'aro.png')
# for the browser: letters dim, key edges bright and brightest on the side nearest to you, as in a photo of a backlit keyboard at night
di=distance_transform_edt(np.asarray(im)>=128)/R*1000; g=gaussian_filter(d,3); gy=np.gradient(g,axis=0); gx=np.gradient(g,axis=1); cerca=np.clip(gy/(np.hypot(gx,gy)+1e-6),-1,1); borde=np.clip(1-di/.45,0,1)*(d<4)
B=gaussian_filter(np.where(d>0,.34+.66*np.clip(cerca,0,1)**1.5,np.where(borde>0,.3*borde+.12,.12)),4); # the case hides the light under the last row: its line is added on top (green)
last=np.zeros_like(B); y0=np.where(np.asarray(im)[:, w//2]>=128)[0].max(); r0=int(y0-.4*R/1000); last[r0:]=((np.exp(-(d/.32)**2)*(.35+.9*u))*np.clip(cerca,0,1)*(d>0))[r0:]; B[r0:]=np.minimum(B[r0:],.34); last=gaussian_filter(last,2)
Image.fromarray((np.clip(np.stack([B,last,B*0],2),0,1)*255).astype(np.uint8)).resize((w//2,h//2)).save(D+'teclas.png')
gm=bpy.data.materials.new('luz'); gm.use_nodes=True; nt=gm.node_tree; nt.nodes.clear(); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(.78,.89,1,1); ml=nt.nodes.new('ShaderNodeMath'); ml.operation='MULTIPLY'; ml.inputs[1].default_value=float(os.environ.get('ARO','2.2'))*KL
nt.links.new(img(nt,D+'aro.png',place(nt,(0,1),(1/(X1-X0),1/(Y1-Y0)),(-X0/(X1-X0),-Y0/(Y1-Y0)))),ml.inputs[0]); nt.links.new(ml.outputs[0],e.inputs[1]); nt.links.new(e.outputs[0],nt.nodes.new('ShaderNodeOutputMaterial').inputs[0])
me=bpy.data.meshes.new('luz'); me.from_pydata([(-.1365,-.0142,.01285),(.1365,-.0142,.01285),(.1365,.0946,.01285),(-.1365,.0946,.01285)],[],[(0,1,2,3)]); me.materials.append(gm); sc.collection.objects.link(bpy.data.objects.new('luz',me))
tune('Material.007',(.006,.006,.007),0,.3); tune('Material.005',(.004,.004,.005),0,.12); tune('Material.016',(.008,.008,.009),0,.5)
b=P(bpy.data.materials['pantalla']); 
for l in list(b.inputs['Roughness'].links): bpy.data.materials['pantalla'].node_tree.links.remove(l)
b.inputs['Roughness'].default_value=.22
def scan(name,a,ax,size,mult,loc=(0,0)):   # Poly Haven scans
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=P(m); L=nt.links.new; v=place(nt,ax,(1/size,1/size),loc)
    x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[7].default_value=(*mult,1); L(img(nt,T+a+'_diff.jpg',v,False,'REPEAT'),x.inputs[6]); L(x.outputs[2],b.inputs['Base Color']); L(img(nt,T+a+'_rough.jpg',v,True,'REPEAT'),b.inputs['Roughness'])
    o=nt.nodes.new('ShaderNodeRGBToBW'); L(img(nt,T+a+'_diff.jpg',v,False,'REPEAT'),o.inputs[0]); q=nt.nodes.new('ShaderNodeBump'); q.inputs['Strength'].default_value=.25; q.inputs['Distance'].default_value=.002; L(o.outputs[0],q.inputs['Height']); L(q.outputs[0],b.inputs['Normal']); return m
sc.objects['desk'].data.materials[0]=scan('mesa','wood_table_worn',(0,1),1.0,(.30,.28,.27),(.2,.4))
def plain(name,col,rough,bump,scale):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); o=nt.nodes.new('ShaderNodeOutputMaterial'); b=nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(b.outputs[0],o.inputs[0]); b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough
    tc=nt.nodes.new('ShaderNodeTexCoord'); n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=8; bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.002; nt.links.new(tc.outputs['Object'],n.inputs[0]); nt.links.new(n.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal']); return m
for n in('alarm_clock_01','houd_hand','minute_hand','second_hand'): sc.objects[n].location.x-=.03
# the charger's cable, going up the wall side
cu=bpy.data.curves.new('cable','CURVE'); cu.dimensions='3D'; cu.bevel_depth=.0021; sp=cu.splines.new('BEZIER'); pts=[(-.178,.045,.010),(-.235,.03,.004),(-.30,.14,.003),(-.285,.30,.02),(-.24,.368,.20),(-.30,.372,.5)]; sp.bezier_points.add(len(pts)-1)
for q,p in zip(sp.bezier_points,pts): q.co=p; q.handle_left_type=q.handle_right_type='AUTO'
co=bpy.data.objects.new('cable',cu); sc.collection.objects.link(co); cu.materials.append(plain('caucho',(.012,.012,.012),.5,0,10))
# behind the desk: a photographed bedroom (Poly Haven "hotel_room", CC0) with every light off
nt=sc.world.node_tree; nt.nodes.clear(); L=nt.links.new; tc=nt.nodes.new('ShaderNodeTexCoord'); r1=nt.nodes.new('ShaderNodeVectorRotate'); r1.rotation_type='X_AXIS'; r1.inputs['Angle'].default_value=math.radians(float(os.environ.get('INC','-4'))); r2=nt.nodes.new('ShaderNodeVectorRotate'); r2.rotation_type='Z_AXIS'; r2.inputs['Angle'].default_value=math.radians(float(os.environ.get('GIRO','140')))
e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(os.environ['S']+'/bg/'+os.environ.get('CUARTO','hotel_room')+'.hdr'); h=nt.nodes.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value=float(os.environ.get('SAT','.55')); x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[7].default_value=(*json.loads(os.environ.get('TINTE','[0.72,0.88,1.2]')),1)
c=nt.nodes.new('ShaderNodeMix'); c.data_type='RGBA'; c.blend_type='DARKEN'; c.inputs[0].default_value=1; c.inputs[7].default_value=(*[float(os.environ.get('TOPE','6'))]*3,1)   # the window is night, not day
# the camera sees the room; the laptop gets almost none of its light, so only the screen lights it
lp=nt.nodes.new('ShaderNodeLightPath'); f=nt.nodes.new('ShaderNodeMix'); f.inputs[2].default_value=float(os.environ.get('LUZ','.005')); f.inputs[3].default_value=float(os.environ.get('FONDO','.085')); g=nt.nodes.new('ShaderNodeGamma'); g.inputs[1].default_value=float(os.environ.get('CONTRASTE','1.2'))
b=nt.nodes.new('ShaderNodeBackground'); o=nt.nodes.new('ShaderNodeOutputWorld')
L(tc.outputs['Generated'],r1.inputs['Vector']); L(r1.outputs[0],r2.inputs['Vector']); L(r2.outputs[0],e.inputs[0]); L(e.outputs[0],c.inputs[6]); L(c.outputs[2],h.inputs['Color']); L(h.outputs[0],x.inputs[6]); L(x.outputs[2],g.inputs[0]); L(g.outputs[0],b.inputs[0]); L(lp.outputs['Is Camera Ray'],f.inputs[0]); L(f.outputs[0],b.inputs[1]); L(b.outputs[0],o.inputs[0])
bpy.ops.wm.save_as_mainfile(filepath=D+'noche.blend'); print('ok')

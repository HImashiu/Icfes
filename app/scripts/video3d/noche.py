# Turns the desk into what a student films at night: the screen is the only light, a dark used laptop with its keys lit, a bare wall
import bpy,os,math,random
from mathutils import Vector,Matrix
D=os.environ['S']+'/real/'; bpy.ops.wm.open_mainfile(filepath=D+'escena.blend'); sc=bpy.context.scene; KL=float(os.environ.get('KL','.75'))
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
def used(m,col,rough,dust=(.15,.146,.138),kd=.75,oil=.22):   # photographed dust lightens and dulls, fingers polish
    nt=m.node_tree; b=P(m); L=nt.links.new; s=nt.nodes.new('ShaderNodeSeparateColor'); L(img(nt,D+'cuerpo.png',place(nt,(0,1),(1/.54,1/.37),(.5,.25/.37))),s.inputs[0])
    k=nt.nodes.new('ShaderNodeMath'); k.operation='MULTIPLY'; k.inputs[1].default_value=kd; L(s.outputs[0],k.inputs[0])
    c=nt.nodes.new('ShaderNodeMix'); c.data_type='RGBA'; c.inputs[6].default_value=(*col,1); c.inputs[7].default_value=(*dust,1); L(k.outputs[0],c.inputs[0]); L(c.outputs[2],b.inputs['Base Color'])
    a=nt.nodes.new('ShaderNodeMix'); a.inputs[2].default_value=rough; a.inputs[3].default_value=oil; L(s.outputs[1],a.inputs[0]); e=nt.nodes.new('ShaderNodeMix'); e.inputs[3].default_value=.9; L(a.outputs[0],e.inputs[2]); L(k.outputs[0],e.inputs[0]); L(e.outputs[0],b.inputs['Roughness'])
m,b=tune('Material.003',(.050,.052,.058),.3,.46); used(m,(.050,.052,.058),.46)
m,b=tune('Material.004',(.016,.016,.018),0,.5); used(m,(.016,.016,.018),.52,oil=.20); b.inputs['Specular IOR Level'].default_value=.4
# the light under the keys: it comes through the letters and leaks around the edges
m,b=tune('Material.002',(.8,.81,.84),0,.6); b.inputs['Emission Color'].default_value=(.86,.94,1,1); b.inputs['Emission Strength'].default_value=KL
gm=bpy.data.materials.new('luz'); gm.use_nodes=True; nt=gm.node_tree; nt.nodes.clear(); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(.86,.94,1,1); e.inputs[1].default_value=KL*.018; nt.links.new(e.outputs[0],nt.nodes.new('ShaderNodeOutputMaterial').inputs[0])
me=bpy.data.meshes.new('luz'); me.from_pydata([(-.1365,-.0142,.0128),(.1365,-.0142,.0128),(.1365,.0946,.0128),(-.1365,.0946,.0128)],[],[(0,1,2,3)]); me.materials.append(gm); sc.collection.objects.link(bpy.data.objects.new('luz',me))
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
# behind the desk: a photographed bedroom (Poly Haven "lythwood_room", CC0) with its bedside lamps on
nt=sc.world.node_tree; nt.nodes.clear(); L=nt.links.new; tc=nt.nodes.new('ShaderNodeTexCoord'); r1=nt.nodes.new('ShaderNodeVectorRotate'); r1.rotation_type='X_AXIS'; r1.inputs['Angle'].default_value=math.radians(float(os.environ.get('INC','3'))); r2=nt.nodes.new('ShaderNodeVectorRotate'); r2.rotation_type='Z_AXIS'; r2.inputs['Angle'].default_value=math.radians(float(os.environ.get('GIRO','50')))
e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(os.environ['S']+'/bg/'+os.environ.get('CUARTO','lythwood_room')+'.hdr'); h=nt.nodes.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value=float(os.environ.get('SAT','.95')); x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[7].default_value=(1.05,.96,.90,1)
c=nt.nodes.new('ShaderNodeMix'); c.data_type='RGBA'; c.blend_type='DARKEN'; c.inputs[0].default_value=1; c.inputs[7].default_value=(*[float(os.environ.get('TOPE','6'))]*3,1)   # the window is night, not day
b=nt.nodes.new('ShaderNodeBackground'); b.inputs[1].default_value=float(os.environ.get('FONDO','.095')); o=nt.nodes.new('ShaderNodeOutputWorld')
L(tc.outputs['Generated'],r1.inputs['Vector']); L(r1.outputs[0],r2.inputs['Vector']); L(r2.outputs[0],e.inputs[0]); L(e.outputs[0],c.inputs[6]); L(c.outputs[2],h.inputs['Color']); L(h.outputs[0],x.inputs[6]); L(x.outputs[2],b.inputs[0]); L(b.outputs[0],o.inputs[0])
bpy.ops.wm.save_as_mainfile(filepath=D+'noche.blend'); print('ok')

import bpy,os,math,glob,sys
from mathutils import Vector,Matrix
S=os.environ['S']; PH=S+'/ph/'; D=S+'/real/'
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
def imp(f): 
    a=set(sc.objects); bpy.ops.import_scene.gltf(filepath=f); return [o for o in sc.objects if o not in a]
def place(objs,loc,rz=0,s=1,only=None,tilt=None):
    objs=[o for o in objs if o.type=='MESH' and (not only or any(o.name.startswith(x) for x in only))]
    M=Matrix.Translation(loc)@Matrix.Rotation(math.radians(rz),4,'Z')@(tilt or Matrix.Identity(4))@Matrix.Scale(s,4)
    for o in objs: w=M@o.matrix_world; o.parent=None; o.matrix_world=w
    return objs
def drop(objs,keep): 
    for o in objs:
        if o not in keep and o.name in bpy.data.objects: bpy.data.objects.remove(o)
def nodes(name):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); o=nt.nodes.new('ShaderNodeOutputMaterial'); return m,nt,o
def pbr(name,img=None,scale=(1,1,1),rot=0,color=(.8,.8,.8),rough=.5,bump=.0,var=.12,gain=1,coat=0):
    m,nt,o=nodes(name); b=nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(b.outputs[0],o.inputs[0]); b.inputs['Roughness'].default_value=rough; b.inputs['Base Color'].default_value=(*color,1); b.inputs['Coat Weight'].default_value=coat
    tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=scale; mp.inputs['Rotation'].default_value=(0,0,rot); nt.links.new(tc.outputs['Object'],mp.inputs[0])
    if img:
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(img); t.projection='BOX'; t.projection_blend=.1; nt.links.new(mp.outputs[0],t.inputs[0]); h=nt.nodes.new('ShaderNodeHueSaturation'); h.inputs['Value'].default_value=gain; nt.links.new(t.outputs[0],h.inputs['Color']); nt.links.new(h.outputs[0],b.inputs['Base Color'])
        if bump: bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.001; nt.links.new(t.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
    n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=14; n.inputs['Detail'].default_value=6; nt.links.new(tc.outputs['Object'],n.inputs[0]); r=nt.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value=.3; r.inputs[2].default_value=.7; r.inputs[3].default_value=max(rough-var,.03); r.inputs[4].default_value=rough+var; nt.links.new(n.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Roughness']); return m
def box(name,size,loc,mat,bev=.002):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.scale=size; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=3; o.data.materials.append(mat); return o
# desk and wall
box('desk',(1.7,.80,.035),(0,.13,-.0175),pbr('nogal',PH+'walnut.jpg',(1.1,1.1,1.1),math.pi/2,rough=.38,bump=.25,gain=.8,coat=.12),.004)
box('wall',(4,.05,2.6),(0,.62,.8),pbr('pared',PH+'plaster.jpg',(.8,.8,.8),rough=.85,bump=.3,gain=.75),.001)
# laptop
L=[o for o in imp(S+'/lap/m14.glb')]; k=.1191; pc=place(L,(0,0,0),0,k); drop(L,pc)
for o in list(pc):
    n=o.name.split('.')[0]
    if n=='Object_23': bpy.data.objects.remove(o); pc.remove(o)   # the logo on the lid
scr=[o for o in pc if o.name.startswith('Object_21')][0]
M={}
for m in {m for o in pc if o!=scr for m in o.data.materials}: 
    b=[x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED']
    if b: b=b[0]; M[m.name]=m; print(m.name,[round(v,3) for v in b.inputs['Base Color'].default_value][:3],'met',b.inputs['Metallic'].default_value,'r',round(b.inputs['Roughness'].default_value,2),'em',[round(v,2) for v in b.inputs['Emission Color'].default_value][:3],b.inputs['Emission Strength'].default_value)
def dirt(m,lo,hi,sc_=9):   # nobody's laptop is spotless: fingers leave shinier patches
    nt=m.node_tree; b=[x for x in nt.nodes if x.type=='BSDF_PRINCIPLED'][0]
    for l in list(b.inputs['Roughness'].links): nt.links.remove(l)
    tc=nt.nodes.new('ShaderNodeTexCoord'); n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=sc_; n.inputs['Detail'].default_value=8; n.inputs['Roughness'].default_value=.65; r=nt.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value=.35; r.inputs[2].default_value=.65; r.inputs[3].default_value=lo; r.inputs[4].default_value=hi; nt.links.new(tc.outputs['Object'],n.inputs[0]); nt.links.new(n.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Roughness'])
# the screen: our page, behind glass
me=scr.data; ps=[scr.matrix_world@v.co for v in me.vertices]; x0,x1=min(p.x for p in ps),max(p.x for p in ps); lo=min(ps,key=lambda p:p.z); hi=max(ps,key=lambda p:p.z); up=Vector((0,hi.y-lo.y,hi.z-lo.z)); print('screen',x0,x1,lo,hi,up.length,(x1-x0)/up.length)
uv=me.uv_layers.new(name='pag') ; me.uv_layers.active=uv
for l in me.loops: p=ps[l.vertex_index]; uv.data[l.index].uv=((p.x-x0)/(x1-x0),(p-Vector((p.x,lo.y,lo.z))).dot(up)/up.length_squared)
m,nt,o=nodes('pantalla'); b=nt.nodes.new('ShaderNodeBsdfPrincipled'); b.inputs['Base Color'].default_value=(.004,.004,.005,1); b.inputs['Roughness'].default_value=.09; u=nt.nodes.new('ShaderNodeUVMap'); u.uv_map='pag'; t=nt.nodes.new('ShaderNodeTexImage'); t.name='PAG'; t.extension='EXTEND'; t.image=bpy.data.images.load(D+'pag.png'); nt.links.new(u.outputs[0],t.inputs[0]); nt.links.new(t.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=3.2; nt.links.new(b.outputs[0],o.inputs[0]); me.materials.clear(); me.materials.append(m)
for p in me.polygons: p.material_index=0
# things around it
a=imp(PH+'desk_lamp_arm_01/desk_lamp_arm_01.gltf'); lamp=place(a,(.50,.36,.0),200,.72); drop(a,lamp)
a=imp(PH+'potted_plant_04/potted_plant_04.gltf'); drop(a,place(a,(-.315,.30,0),30,.8))
a=imp(PH+'alarm_clock_01/alarm_clock_01.gltf'); drop(a,place(a,(.27,.34,0),-14,.8))
a=imp(PH+'binder_notebook/binder_notebook.gltf'); drop(a,place(a,(-.36,-.06,.002),16,.9,['binder_notebook']) if False else place([x for x in a if x.name.split('.')[0]!='binder_notebook_closed'],(-.40,-.05,.003),12,.95))
a=imp(PH+'office_notepads/office_notepads.gltf'); drop(a,place(a,(-.15,-.09,0),4,.8,['office_notepads_sticky_stack']) and [x for x in a if x.name.startswith('office_notepads_sticky_stack')])
a=imp(PH+'stationery_supplies/stationery_supplies.gltf'); drop(a,place(a,(-.24,.02,.002),65,1,['stationery_supplies_pen_blue','stationery_supplies_pencil_used']))
# books, standing against the wall
bf=glob.glob(PH+'decorative_book_set_01/*.blend')[0]
with bpy.data.libraries.load(bf) as (src,dst): dst.objects=src.objects
bo=[o for o in dst.objects if o and o.type=='MESH']
for o in bo: sc.collection.objects.link(o)
bpy.context.view_layer.update()
info=[]
for o in bo:
    q=[o.matrix_world@Vector(c) for c in o.bound_box]; info.append((min(p.x for p in q),max(p.x for p in q),min(p.y for p in q),max(p.y for p in q),min(p.z for p in q),max(p.z for p in q),o))
info.sort(key=lambda i:i[0]); print('books',len(info),[round(v,2) for v in info[0][:6]],[round(v,2) for v in info[-1][:6]])
keep=[i for i in info if i[1]-i[0]<.12][:int(os.environ.get('NB',16))]; bx=keep[0][0]
for i in info:
    if i not in keep: bpy.data.objects.remove(i[6])
    else: o=i[6]; w=o.matrix_world.copy(); o.parent=None; o.matrix_world=Matrix.Translation((-.255-bx+.02,.44-i[3]+.1,-i[4]))@w
print('ancho',keep[-1][1]-bx)
for im in bpy.data.images:
    if im.filepath and not os.path.exists(bpy.path.abspath(im.filepath)): print('falta',im.filepath)
# light: a warm bulb inside the lamp head, a little blue from the window
bpy.context.view_layer.update(); lp=[lamp[0].matrix_world@v.co for v in lamp[0].data.vertices]; print('lamp',[round(min(p[i] for p in lp),2) for i in range(3)],[round(max(p[i] for p in lp),2) for i in range(3)])
def area(name,loc,to,size,e,col):
    l=bpy.data.lights.new(name,'AREA'); l.energy=e; l.size=size; l.color=col; o=bpy.data.objects.new(name,l); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o); return o
area('ventana',(-1.6,-.6,1.3),(0,.1,.1),.9,2.2,(.45,.62,1)); 
mi=[m for m in lamp[0].data.materials]; print([x.name for x in mi]); li=[i for i,m in enumerate(mi) if 'light' in m.name][0]
c=[lamp[0].matrix_world@lamp[0].data.vertices[v].co for p in lamp[0].data.polygons if p.material_index==li for v in p.vertices]; c=sum(c,Vector())/len(c); print('bulb',c)
m,nt,o=nodes('bombillo'); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(1,.56,.24,1); e.inputs[1].default_value=18; nt.links.new(e.outputs[0],o.inputs[0]); lamp[0].data.materials[li]=m
h=area('lampara',tuple(c+Vector((-.02,-.02,-.03))),(-.05,-.12,0),.07,5.5,(1,.60,.30)); h.data.spread=math.radians(150)
area('techo',(.6,-.9,1.9),(0,.1,0),1.2,.9,(1,.72,.48))
dirt(M['Material.003'],.43,.485,22); dirt(M['Material.004'],.38,.5,40); dirt(M['Material.007'],.10,.24,12)
M['Material.003'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.60,.605,.62,1)
lt=[x for x in M['Material.002'].node_tree.nodes if x.type=='BSDF_PRINCIPLED'][0]; lt.inputs['Emission Strength'].default_value=.55
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; (w.node_tree.nodes.get('Background') or w.node_tree.nodes[0]).inputs[0].default_value=(.0012,.0016,.0025,1)
cam=bpy.data.cameras.new('cam'); co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co
r=sc.render; r.engine='CYCLES'; r.resolution_x=1080; r.resolution_y=1920; sc.cycles.use_denoising=True; sc.cycles.max_bounces=6; sc.cycles.caustics_reflective=False; sc.cycles.caustics_refractive=False; sc.cycles.use_adaptive_sampling=True
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast' if False else 'None'
bpy.ops.file.pack_all() if False else None
bpy.ops.wm.save_as_mainfile(filepath=D+'escena.blend')

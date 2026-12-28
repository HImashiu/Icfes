# One take: photos along the path of the hand, before (e1a) and after (e1b) the answer; the browser walks between them
import bpy,os,json,math,time
from mathutils import Matrix,Vector
D=os.environ['S']+'/real/'; bpy.ops.wm.open_mainfile(filepath=D+'noche.blend'); sc=bpy.context.scene; r=sc.render; c=sc.camera; tx=bpy.data.materials['pantalla'].node_tree.nodes['PAG']
G=json.load(open(D+'camino.json')); m0=bpy.data.objects['Object_17']; mid=Vector((0,.15,.12)); r.resolution_percentage=85; r.threads_mode='FIXED'; r.threads=4; cams={}; sc.cycles.denoising_input_passes='RGB_ALBEDO_NORMAL'; sc.cycles.denoising_prefilter='ACCURATE'; r.use_persistent_data=True
c.rotation_mode='QUATERNION'; d=c.data; d.sensor_fit='VERTICAL'; d.angle=math.radians(G['fov']); d.clip_start=.01; d.dof.use_dof=True
for i in range(len(G['k'])):
    n=f'k{i}'; M=Matrix(G['k'][i]); c.matrix_world=M; d.angle=math.radians(G['fovs'][i]); d.dof.focus_distance=max(.12,(mid-M.translation).dot(-M.col[2].to_3d())); bpy.context.view_layer.update(); cams[n]={'m':[list(x) for x in c.matrix_world],'fov':G['fovs'][i]}; json.dump(cams,open(D+'cams.json','w'))
    d.dof.aperture_fstop=1000; sc.cycles.samples=1; sc.cycles.use_denoising=False; sc.view_layers[0].use_pass_z=True; r.image_settings.media_type='MULTI_LAYER_IMAGE'; r.image_settings.file_format='OPEN_EXR_MULTILAYER'; r.image_settings.color_depth='32'; r.filepath=D+n+'_z.exr'; bpy.ops.render.render(write_still=True)
    d.dof.aperture_fstop=d.lens/3; sc.cycles.samples=18; sc.cycles.use_denoising=True; sc.view_layers[0].use_pass_z=False; r.image_settings.media_type='IMAGE'; r.image_settings.file_format='OPEN_EXR'; r.image_settings.color_depth='16'
    for p in('e1a','e1b'):
        t=time.time(); tx.image=bpy.data.images.load(D+p+'.png',check_existing=True); r.filepath=D+f'{n}_{p}.exr'; bpy.ops.render.render(write_still=True); print('TOMA',n,p,round(time.time()-t),flush=True)
print('LISTO',flush=True)

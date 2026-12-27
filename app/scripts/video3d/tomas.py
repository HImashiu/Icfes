import bpy,os,json,math,time
from mathutils import Vector,Quaternion
D=os.environ['S']+'/real/'; bpy.ops.wm.open_mainfile(filepath=D+'escena.blend'); sc=bpy.context.scene; r=sc.render; c=sc.camera; tx=bpy.data.materials['pantalla'].node_tree.nodes['PAG']
T=[['s2',[.03,-.35,.29],[0,.17,.128],46,.025,5.6,['e1a']],['s3',[-.10,-.24,.235],[-.03,.158,.092],44,-.055,5.6,['e1a','e1b']],['s1',[.07,-.72,.47],[.0,.13,.075],47,.03,4,['e1a']],['s5',[-.33,-.50,.31],[.03,.14,.075],50,-.04,4,['e1b']]]
r.resolution_percentage=75; r.image_settings.color_depth='16'; r.threads_mode='FIXED'; r.threads=4; cams={}
for n,eye,at,fov,roll,f,pg in T:
    c.location=eye; q=(Vector(at)-Vector(eye)).to_track_quat('-Z','Y'); c.rotation_mode='QUATERNION'; c.rotation_quaternion=q@Quaternion((0,0,1),roll); d=c.data; d.sensor_fit='VERTICAL'; d.angle=math.radians(fov); d.dof.use_dof=True; d.dof.focus_distance=(Vector(at)-Vector(eye)).length; d.dof.aperture_fstop=f; d.clip_start=.01
    bpy.context.view_layer.update(); cams[n]={'m':[list(x) for x in c.matrix_world],'fov':fov}; json.dump(cams,open(D+'cams.json','w'))
    d.dof.use_dof=False; sc.cycles.samples=1; sc.cycles.use_denoising=False; sc.view_layers[0].use_pass_z=True; r.image_settings.media_type='MULTI_LAYER_IMAGE'; r.image_settings.file_format='OPEN_EXR_MULTILAYER'; r.image_settings.color_depth='32'; r.filepath=D+n+'_z.exr'; bpy.ops.render.render(write_still=True)
    d.dof.use_dof=True; sc.cycles.samples=44; sc.cycles.use_denoising=True; sc.view_layers[0].use_pass_z=False; r.image_settings.media_type='IMAGE'; r.image_settings.file_format='OPEN_EXR'; r.image_settings.color_depth='16'
    for p in pg:
        t=time.time(); tx.image=bpy.data.images.load(D+p+'.png'); r.filepath=D+f'{n}_{p}.exr'; bpy.ops.render.render(write_still=True); print('TOMA',n,p,round(time.time()-t),flush=True)
print('LISTO',flush=True)

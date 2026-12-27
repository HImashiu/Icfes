// Films a path-traced photo of the desk by hand: each shot is one render with its depth, so the camera can move a little
// and near things slide over far ones. The screen is drawn live on top, with its pixels.
const W=1080,H=1920,cv=document.getElementById('c');cv.width=W;cv.height=H;const gl=cv.getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});for(const e of['EXT_color_buffer_float','OES_texture_float_linear'])gl.getExtension(e);const an=gl.getExtension('EXT_texture_filter_anisotropic');
const TT=await (await fetch('tomas.json')).json();
const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,'#version 300 es\nprecision highp float;\n'+s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o};
const prog=(v,f)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));const u={};return{p,u:n=>u[n]??=gl.getUniformLocation(p,n)}};
const par=(min,mag=gl.LINEAR)=>{gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,min);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,mag);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE)};
const buf=async f=>(await fetch(f)).arrayBuffer();
const shots={};async function shot(n){if(shots[n])return shots[n];const k=n.split('_')[0],i=TT[k],t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,i.w,i.h,0,gl.RGBA,gl.HALF_FLOAT,new Uint16Array(await buf(n+'.bin')));par(gl.LINEAR);
 const z=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,z);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,i.zw,i.zh,0,gl.RED,gl.FLOAT,new Float32Array(await buf(k+'_z.bin')));par(gl.NEAREST,gl.NEAREST);
 const id=new Uint32Array((i.zw-1)*(i.zh-1)*6);let o=0;for(let y=0;y<i.zh-1;y++)for(let x=0;x<i.zw-1;x++){const a=y*i.zw+x;id.set([a,a+1,a+i.zw,a+1,a+i.zw+1,a+i.zw],o);o+=6}const v=gl.createVertexArray();gl.bindVertexArray(v);const b=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,id,gl.STATIC_DRAW);return shots[n]={...i,t,z,v,n:id.length}}
const img=s=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=s});const pages={};for(const p of['e1a','e1b'])pages[p]=await img(p+'.png');await document.fonts.load('800 60px F');
const scr=document.createElement('canvas');scr.width=2080;scr.height=1300;const sc=scr.getContext('2d'),sT=gl.createTexture();let last='';
function page(p,cur){const k=p+cur;if(k===last)return;last=k;sc.drawImage(pages[p],0,0,2080,1300);if(cur){sc.save();sc.translate(cur[0]*2,cur[1]*2);sc.scale(2.5,2.5);sc.beginPath();[[0,0],[0,17],[4,13.2],[6.6,19.2],[9.2,18.1],[6.7,12.3],[12,12]].forEach(([a,b],i)=>i?sc.lineTo(a,b):sc.moveTo(a,b));sc.closePath();sc.fillStyle='#000';sc.fill();sc.lineWidth=1.3;sc.strokeStyle='#fff';sc.stroke();sc.restore()}
 gl.bindTexture(gl.TEXTURE_2D,sT);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,scr);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.generateMipmap(gl.TEXTURE_2D);par(gl.LINEAR_MIPMAP_LINEAR);if(an)gl.texParameterf(gl.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,8)}
const foto=prog(`uniform sampler2D uZ;uniform mat4 uM,uVP;uniform vec2 uT;uniform ivec2 uS;out vec2 u;void main(){ivec2 i=ivec2(gl_VertexID%uS.x,gl_VertexID/uS.x);float z=texelFetch(uZ,i,0).r;u=(vec2(i)*3.+1.5)/(vec2(uS)*3.);vec2 e=u;if(i.x==0)e.x=-.12;if(i.y==0)e.y=-.12;if(i.x==uS.x-1)e.x=1.12;if(i.y==uS.y-1)e.y=1.12;gl_Position=uVP*(uM*vec4((e*2.-1.)*uT*z,-z,1));}`,`in vec2 u;out vec4 o;uniform sampler2D uP;void main(){o=vec4(texture(uP,u).rgb,1);}`);
const Q=[[-.17454,.1338,.0359],[.34908,0,0],[0,.0755,.2040]];
const lcd=prog(`uniform mat4 uVP;uniform vec3 a,x,y;out vec2 uv;void main(){uv=vec2(gl_VertexID&1,gl_VertexID>>1);gl_Position=uVP*vec4(a+x*uv.x+y*uv.y,1);gl_Position.z-=.0006*gl_Position.w;}`,`in vec2 uv;out vec4 o;uniform sampler2D s;uniform float dim;
void main(){vec2 N=vec2(1040.,650.),g=uv*N,w=fwidth(g);float fp=max(w.x,w.y);vec2 f=fract(g);vec3 c=texture(s,uv).rgb;
 float e=max(w.x*1.2,.03);vec3 b;for(int i=0;i<3;i++)b[i]=smoothstep(.155+e,.155-e*.3,abs(f.x-(float(i)+.5)/3.));vec3 px=textureLod(s,(floor(g)+.5)/N,1.).rgb*b*smoothstep(.44+e,.44-e*.3,abs(f.y-.5))*3.;
 float mo=sin(g.x*6.2832*.985+uv.y*9.)*sin(g.y*6.2832*.99+uv.x*7.);c*=1.+.035*mo*vec3(1,-.6,.8)*smoothstep(.3,.8,fp)*(1.-smoothstep(1.4,2.4,fp));c=mix(c,px,1.-smoothstep(.2,.5,fp));
 vec2 q=(abs(uv-.5)-.5)*vec2(34.9,21.75)+.32;if(q.x>0.&&q.y>0.&&length(q)>.32)discard;o=vec4((c*dim+vec3(.0012,.0014,.0016))*3.2,1);}`);
const quad=`out vec2 u;void main(){u=vec2(gl_VertexID&1,gl_VertexID>>1);gl_Position=vec4(u*2.-1.,0,1);}`;
const copy=prog(quad,`in vec2 u;out vec4 o;uniform sampler2D t;uniform float k;void main(){o=texture(t,u)*k;}`);
const blur=prog(quad,`in vec2 u;out vec4 o;uniform sampler2D t;uniform vec2 d;void main(){vec3 c=vec3(0);float s=0.;for(int i=-9;i<=9;i++){float w=exp(-float(i*i)/32.);c+=min(texture(t,u+d*float(i)).rgb,vec3(6.))*w;s+=w;}o=vec4(c/s,1);}`);
const film=prog(quad,`in vec2 u;out vec4 o;uniform sampler2D t,b0,b1,b2,b3;uniform float ev,seed,foc;uniform vec2 px;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}float g(vec2 p){return (h(p)+h(p+17.3)+h(p+41.7)-1.5)*1.15;}
vec3 T(vec2 v){return mix(texture(t,v).rgb,texture(b0,v).rgb,foc);}
void main(){vec2 c=u-.5;float r2=dot(c*vec2(.5625,1.),c*vec2(.5625,1.));vec3 x=vec3(T(u+c*.0007).r,T(u).g,T(u-c*.0007).b);
 vec2 k=px*1.4;vec3 s=(T(u+vec2(k.x,0))+T(u-vec2(k.x,0))+T(u+vec2(0,k.y))+T(u-vec2(0,k.y)))*.25;x=max(x+(x-s)*.55,0.);
 x+=texture(b1,u).rgb*.012+texture(b2,u).rgb*.011+texture(b3,u).rgb*.013;x*=ev*(1.-.55*r2);
 vec2 p=floor(u/px),q=floor(p/2.);float L=dot(x,vec3(.33));x+=.020*sqrt(L+.0006)*(vec3(g(p+seed*91.))*.7+vec3(g(q+seed*37.),g(q+seed*53.),g(q+seed*71.))*.9);x=max(x,0.)*.62;
 x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);x=pow(x,vec3(1./2.2));x=mix(vec3(dot(x,vec3(.3,.59,.11))),x,1.2);o=vec4(x*.978+.016,1);}`);
const rt=(w,h,d)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA16F,w,h);par(gl.LINEAR);const b=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,b);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);if(d){const r=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,r);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,r)}return{t,b,w,h}};
const one=rt(W,H,1),acc=rt(W,H),py=[2,4,8,20].map(k=>[rt(W/k|0,H/k|0),rt(W/k|0,H/k|0)]);
const on=r=>{gl.bindFramebuffer(gl.FRAMEBUFFER,r?r.b:null);gl.viewport(0,0,r?r.w:W,r?r.h:H)},bind=(u,t,n)=>{gl.activeTexture(gl.TEXTURE0+n);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(u,n);gl.activeTexture(gl.TEXTURE7)};
const mul=(a,b)=>{const o=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++)for(let k=0;k<4;k++)o[j*4+i]+=a[k*4+i]*b[j*4+k];return o};
const rot=(x,y,z)=>{const[a,b,c,d,e,f]=[Math.cos(x),Math.sin(x),Math.cos(y),Math.sin(y),Math.cos(z),Math.sin(z)];return mul(mul([c,0,-d,0,0,1,0,0,d,0,c,0,0,0,0,1],[1,0,0,0,0,a,b,0,0,-b,a,0,0,0,0,1]),[e,f,0,0,-f,e,0,0,0,0,1,0,0,0,0,1])};
const inv=m=>{const o=new Float32Array(16);for(let i=0;i<3;i++)for(let j=0;j<3;j++)o[j*4+i]=m[i*4+j];for(let i=0;i<3;i++)o[12+i]=-(m[12]*m[i*4]+m[13]*m[i*4+1]+m[14]*m[i*4+2]);o[15]=1;return o};
// a hand: slow sway, breathing, and a little tremor
const S=(t,a)=>a.reduce((s,[f,k,p])=>s+k*Math.sin(6.2832*f*t+p),0);
const hand=(t,q)=>({p:[S(t,[[.23,.0045,q],[.61,.0018,q*2],[1.7,.0004,q*3]]),S(t,[[.27,.0040,q*1.7],[.71,.0016,q*.6],[2.1,.0004,q]]),S(t,[[.19,.004,q*2.3],[.5,.0014,q]])],r:[S(t,[[.31,.0055,q*1.3],[.83,.0024,q*2.1],[2.6,.0007,q],[6.3,.00025,q*5]]),S(t,[[.26,.006,q*.9],[.77,.0024,q*1.9],[2.3,.0007,q*4],[5.7,.00025,q]]),S(t,[[.21,.007,q*3.1],[.9,.002,q]])]});
export async function draw({shot:n,t,q,push=0,pan=0,x0=0,zoom=.885,pg,cur,ev=.85,seed=0,foc=0,sub=2}){const s=await shot(n);page(pg,cur);const M=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++)M[j*4+i]=s.m[i][j];const T=Math.tan(s.fov*Math.PI/360),Td=T*zoom,z0=.01,z1=9;
 on(acc);gl.disable(gl.BLEND);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
 for(let i=0;i<sub;i++){const h=hand(t+(i/sub-.25)/60,q),C=mul(mul(M,[1,0,0,0,0,1,0,0,0,0,1,0,h.p[0]*.75+x0+pan,h.p[1],h.p[2]-push,1]),rot(...h.r.map(v=>v*.75))),j=[(i%2-.5)*.5,((i>>1)%2-.5)*.5],P=new Float32Array([1/(Td*W/H),0,0,0,0,1/Td,0,0,j[0]/W,j[1]/H,-(z1+z0)/(z1-z0),-1,0,0,-2*z1*z0/(z1-z0),0]),VP=mul(P,inv(C));
  on(one);gl.enable(gl.DEPTH_TEST);gl.clearColor(.002,.002,.002,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(foto.p);gl.uniformMatrix4fv(foto.u('uM'),false,M);gl.uniformMatrix4fv(foto.u('uVP'),false,VP);gl.uniform2f(foto.u('uT'),T*W/H,T);gl.uniform2i(foto.u('uS'),s.zw,s.zh);bind(foto.u('uZ'),s.z,0);bind(foto.u('uP'),s.t,1);gl.bindVertexArray(s.v);gl.drawElements(gl.TRIANGLES,s.n,gl.UNSIGNED_INT,0);
  gl.bindVertexArray(null);gl.useProgram(lcd.p);gl.uniformMatrix4fv(lcd.u('uVP'),false,VP);['a','x','y'].forEach((k,i)=>gl.uniform3fv(lcd.u(k),Q[i]));gl.uniform1f(lcd.u('dim'),1);bind(lcd.u('s'),sT,2);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  gl.disable(gl.DEPTH_TEST);on(acc);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.useProgram(copy.p);bind(copy.u('t'),one.t,3);gl.uniform1f(copy.u('k'),1/sub);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.disable(gl.BLEND)}
 gl.useProgram(blur.p);py.forEach(([x,y],i)=>{on(x);bind(blur.u('t'),i?py[i-1][1].t:acc.t,3);gl.uniform2f(blur.u('d'),1/x.w,0);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);on(y);bind(blur.u('t'),x.t,3);gl.uniform2f(blur.u('d'),0,1/x.h);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)});
 on(null);gl.useProgram(film.p);bind(film.u('t'),acc.t,3);py.forEach((p,i)=>bind(film.u('b'+i),p[1].t,i?3+i:0));gl.uniform1f(film.u('ev'),ev);gl.uniform1f(film.u('seed'),seed);gl.uniform1f(film.u('foc'),foc);gl.uniform2f(film.u('px'),1/W,1/H);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.finish()}
const tc=document.getElementById('t').getContext('2d');
function text(s,y,z=74,k=1){tc.clearRect(0,0,W,H);if(!s)return;tc.save();tc.translate(W/2,y);tc.scale(k,k);tc.font=`800 ${z}px F`;tc.textAlign='center';tc.textBaseline='middle';tc.lineJoin='round';const L=s.split('\n');L.forEach((l,i)=>{const v=(i-(L.length-1)/2)*z*1.2;tc.lineWidth=z*.2;tc.strokeStyle='#000';tc.strokeText(l,0,v);tc.fillStyle='#fff';tc.fillText(l,0,v)});tc.restore()}
// ---- the story
const G=(await (await fetch('guion.json')).json());window.G=G;
const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
function cursor(t){const K=G.cursor;if(t<=K[0][0])return K[0].slice(1);for(let i=1;i<K.length;i++)if(t<K[i][0]){const[a,x,y]=K[i-1],[b,u,v]=K[i],e=ease((t-a)/(b-a)),w=Math.sin(e*3.1416)*Math.min(14,Math.hypot(u-x,v-y)*.12);return[x+(u-x)*e+w,y+(v-y)*e-w].map(n=>Math.round(n*4)/4)}return K.at(-1).slice(1)}
window.frame=async f=>{const t=f/G.fps,s=G.shots.findLast(s=>t>=s.t),c=G.text.findLast(c=>t>=c.t),k=t-s.t;await draw({...s,shot:s.shot,t:t+3,push:(s.push||0)*k,pan:(s.pan||0)*k,pg:t>=G.click?'e1b':'e1a',cur:cursor(t),seed:(f%97)/97+.01,foc:s.af?Math.max(0,1-k/.3)*.9:0});const a=c?(t-c.t):1;text(c&&c.s,c?c.y||470:0,c&&c.z,1+.12*Math.max(0,1-a/.1)*(c&&c.pop?1:.0));};
window.listo=true;

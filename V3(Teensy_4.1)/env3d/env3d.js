// 동작테스트의 3D 환경: V3 콘트롤러와 타겟 4개를 그리고 누른 자리를 알려 준다.
// 엔진(simulator.html 의 <script id="ui">)을 직접 부르지 않는다. 아래 io 로만 주고받으므로 이 폴더를 통째로 빼도 엔진과 패널은 그대로 돌아간다.
//  읽기: io.fb, io.W, io.H (RGB565 화면 버퍼), io.stamp() (화면이 바뀌면 달라지는 수), io.on() 전원, io.up(i) 타겟 i가 서 있는지, io.led(i) 키 불빛 0~1, io.held(i) 눌린 키, io.vol() 0~100, io.cover() 패널이 가린 [오른쪽, 아래] 비율
//  보내기: io.keyDown(i), io.keyUp(i), io.lcdDown(x, y), io.lcdUp(), io.hit(i), io.power(켜기), io.setVol(v), io.blank() 아무것도 없는 곳을 누름(없어도 된다), io.lost() 그래픽 칩이 멈춰 더 그릴 수 없음
// 돌려주는 것: frame(ms), lid(0|1), opened(), view(이름), touch(), dispose()
window.ENV3D=(io,cv,CT,TG)=>{'use strict';
// 그래픽 부담 단계. LT: 손가락으로 쓰는 기기, WK: 그중 메모리가 4GB 이하이거나 3D를 보다가 꺼진 적이 있는 구형 기기(그림자 지도와 가장자리 다듬기를 아예 쓰지 않는다). 시험할 때는 주소 뒤에 ?lite, ?weak
const bad=()=>{try{return!!localStorage.getItem('env3dBad')}catch{return false}},WK=/[?&]weak/.test(location.search)||matchMedia('(pointer:coarse)').matches&&((navigator.deviceMemory||8)<=4||bad()),LT=WK||matchMedia('(pointer:coarse)').matches||/[?&]lite/.test(location.search);
const gl=cv.getContext('webgl2',{antialias:!WK});if(!gl)throw Error('WebGL2 없음');
// ---- 가벼운 그리기(사용자 지적 2027-01-02: 구형 태블릿이 그래픽 부담으로 멈추고 재부팅됨) ----
// 손가락으로 쓰는 기기(LT)는 화소 수, 그림자 지도, 셰이더를 줄이고 1초에 30장까지만 그린다. 모든 기기에서 앞 장면이 끝나야 다음 장면을 보내고(gate), 그래도 느리면 화소 수(qy)를 더 낮춘다
const SZ=WK?4:LT?1024:2048;let fen=null,late=0,slow=0,qy=1,dead=false;
const gate=()=>{if(dead||gl.isContextLost())return false;if(!fen)return true;if(gl.getSyncParameter(fen,gl.SYNC_STATUS)===gl.UNSIGNALED&&late<90){late++;return false}gl.deleteSync(fen);fen=null;slow=late>3?slow+1:Math.max(0,slow-1);late=0;if(slow>2&&qy>.45){qy*=.8;slow=0;dirty=1}return true};
const sent=()=>{fen=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush()},ratio=()=>Math.min(devicePixelRatio||1,2,LT?Math.sqrt((WK?6e5:1.1e6)/(Wd()*H())):9)*qy;
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();if(!dead){dead=true;io.lost()}});
// ---- 행렬(열 우선) ----
const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o},I=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const tr=(x,y,z)=>{const m=I();m[12]=x;m[13]=y;m[14]=z;return m},rotX=(a,y,z)=>{const c=Math.cos(a),s=Math.sin(a),m=I();m[5]=c;m[6]=s;m[9]=-s;m[10]=c;m[13]=y-c*y+s*z;m[14]=z-s*y-c*z;return m};
const rotZ=(a,x,y)=>{const c=Math.cos(a),s=Math.sin(a),m=I();m[0]=c;m[1]=s;m[4]=-s;m[5]=c;m[12]=x-c*x+s*y;m[13]=y-s*x-c*y;return m};
const ap=(m,p)=>[0,1,2].map(i=>m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]+m[12+i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],nrm=a=>{const l=Math.hypot(...a);return a.map(v=>v/l)};
const look=(e,t,u)=>{const z=nrm(sub(e,t)),x=nrm(cross(u,z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1])};
const persp=(f,a,n,r)=>{const t=1/Math.tan(f/2);return new Float32Array([t/a,0,0,0,0,t,0,0,0,0,(r+n)/(n-r),-1,0,0,2*r*n/(n-r),0])},ortho=(s,n,f)=>new Float32Array([1/s,0,0,0,0,1/s,0,0,0,0,-2/(f-n),0,0,0,-(f+n)/(f-n),1]);
// ---- 셰이더 ----
// 흐린 날 배경(2027-01-02 사용자 지시): 위는 구름 낀 하늘, 아래는 그늘진 바닥. 해가 가려 그림자는 옅고 넓게 번진다. 화면에 고정된 그림이고 바닥판은 멀어질수록 이 그림으로 스민다
const BGH=`uniform vec2 scr;float bh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}float bn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(bh(i),bh(i+vec2(1,0)),f.x),mix(bh(i+vec2(0,1)),bh(i+1.),f.x),f.y);}`,BGB=`
vec3 bgd(){vec2 u=gl_FragCoord.xy/scr;float y=u.y;vec2 q=vec2((u.x-.5)*scr.x/scr.y*3.,y*8.)+20.;q+=.7*vec2(bn(q*.6),bn(q*.6+9.));float n=bn(q)*.5+bn(q*2.1+5.)*.3+bn(q*4.3+11.)*.2;vec3 c=mix(vec3(.80,.815,.83),vec3(.61,.645,.685),smoothstep(.45,1.05,y))+(n-.5)*.17*smoothstep(.48,.85,y);return mix(vec3(.665,.66,.64),c,smoothstep(.24,.62,y));}`,BGF=BGH+BGB,DF=(LT?'#define LT\n':'')+(WK?'#define WK\n':'');   // 배경은 창 크기가 바뀔 때 한 번만 그려 두고(bgt) 그 그림을 쓴다
const VS=`#version 300 es
precision highp float;precision highp int;
layout(location=0)in vec3 p;layout(location=1)in vec3 n;uniform mat4 VP,G,L;uniform float Q;out vec3 wp,wn,lp,ln;out vec4 sp;
void main(){lp=p*Q;ln=n;vec4 w=G*vec4(lp,1.);wp=w.xyz;wn=mat3(G)*n;sp=L*w;gl_Position=VP*w;}`;
const FS=`#version 300 es
${DF}precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DShadow;
in vec3 wp,wn,lp,ln;in vec4 sp;out vec4 o;uniform vec3 glow;uniform vec3 eye,col,LD,to,tu,tv,tn;uniform vec4 mat;uniform float type,alpha,emi;uniform sampler2D tex,bgt;uniform sampler2DShadow sh,sh2;uniform mat4 L2;uniform float wide;
${BGH}
vec3 bgd(){return texture(bgt,gl_FragCoord.xy/scr).rgb;}
float h(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+1.),f.x),f.y),f.z);}
float shadow1(vec3 N){vec3 c=sp.xyz/sp.w*.5+.5;if(any(lessThan(c,vec3(0)))||any(greaterThan(c,vec3(1))))return 1.;float s=0.,b=.0009+.0016*(1.-max(dot(N,LD),0.));
#ifdef LT
for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture(sh,vec3(c.xy+vec2(i,j)*2./2048.,c.z-b*1.6));return s/9.;
#else
for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)s+=texture(sh,vec3(c.xy+vec2(i,j)*1.1/2048.,c.z-b));return s/25.;
#endif
}
float shadow(vec3 N){
#ifdef WK
return 1.;
#endif
#ifdef LT
if(wide<.5)return shadow1(N);float s=1.;
#else
float s=shadow1(N);if(wide<.5)return s;
#endif
vec3 c=(L2*vec4(wp,1.)).xyz*.5+.5;if(any(lessThan(c,vec3(0)))||any(greaterThan(c,vec3(1))))return s;float q=0.,b=.0011+.002*(1.-max(dot(N,LD),0.));for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)q+=texture(sh2,vec3(c.xy+vec2(i,j)*1.6/2048.,c.z-b));return min(s,q/9.);}
vec3 env(vec3 r,float ro){float u=r.z*.5+.5;vec3 c=mix(vec3(.38,.375,.36),mix(vec3(.58,.60,.63),vec3(.86,.89,.93),smoothstep(.5,1.,u)),smoothstep(.42-ro*.35,.56+ro*.35,u));
 float w=mix(.05,.45,ro);c+=vec3(.40,.41,.42)*smoothstep(1.-w*1.3-.03,1.-w*.4+.02,dot(r,normalize(vec3(-.45,-.5,.85))))*(1.-ro*.75);c+=vec3(.15)*smoothstep(1.-w*1.1-.03,1.-w*.4+.02,dot(r,normalize(vec3(.8,.25,.6))))*(1.-ro*.75);return c;}
// 타겟 재질: 결이 있는 스테인리스(type 6). 평평한 판도 자리마다 비치는 곳이 달라지도록 가까운 방을 비추는 것으로 계산한다
vec3 room(vec3 r){float z=r.z;vec3 c=mix(vec3(.20,.21,.22),vec3(.60,.63,.67),smoothstep(-.02,.75,z));c=mix(c,vec3(.44,.435,.42),smoothstep(.05,-.28,z));
 float a=dot(r,normalize(vec3(-.5,-.35,.8))),b=dot(r,normalize(vec3(.75,.45,.5)));c+=vec3(.42,.43,.45)*smoothstep(.60,.99,a)+.5*smoothstep(.84,.97,b)+.5*smoothstep(.10,.0,abs(r.y*.8+r.z*.6-.62))*smoothstep(.1,.5,z);return c;}
float ln1(float v,float u,float f,float w){return (vn(vec3(v*f,u*.03*f,3.))-.5)*clamp(1.2-w*f*.9,0.,1.);}
vec3 steel(vec3 N,vec3 V,float s){vec3 m=normalize(ln);bool sd=abs(m.x)>.7;vec3 g=sd?vec3(0.,1.,0.):vec3(1.,0.,0.),p=normalize(cross(m,g));float v=dot(lp,p),u=dot(lp,g),w=length(fwidth(lp));
 float q=
#ifdef WK
ln1(v+31.,u,1.7,w)*1.2,cl=0.;
#else
ln1(v,u,5.,w)*.9+ln1(v+31.,u,1.7,w)*.7+ln1(v+77.,u,.5,w)*.45,cl=vn(lp*.035+5.)-.5;
#endif
vec3 up=abs(N.z)>.9?vec3(0.,1.,0.):vec3(0.,0.,1.),t=normalize(up-N*dot(up,N));
 vec3 n=normalize(N+t*(q*.10+cl*.10)),R=reflect(-V,n);R=normalize(R+(wp-vec3(0.,480.,60.))*vec3(.0011,.0032,.0035));
 
#ifdef LT
vec3 c=.5*(room(normalize(R+t*.14))+room(normalize(R-t*.14)));
#else
vec3 c=room(R)*.5+.25*(room(normalize(R+t*.22))+room(normalize(R-t*.22)));
#endif
float nv=max(dot(N,V),0.);vec3 H=normalize(LD+V);float hs=pow(max(1.-pow(dot(normalize(t*1.+N*.0),H),2.),0.),40.)*max(dot(N,LD),0.)*s;
 return c*vec3(.38,.377,.371)*(1.+q*.28+cl*.16)*mix(.62,1.,s)*(1.+.35*pow(1.-nv,4.))+hs*.05;}
// 흐린 날 바닥 그림자: 넓게 번진 옅은 그늘
float bx(vec2 c,vec2 h){vec2 d=abs(wp.xy-c)-h;return smoothstep(-6.,34.,length(max(d,0.))+min(max(d.x,d.y),0.));}
float soft(){float a=0.;
#ifdef WK
return min(bx(vec2(0.,30.)+vec2(18.,20.),vec2(59.,85.)),bx(vec2((clamp(floor(wp.x/150.),-2.,1.)+.5)*150.,0.)+vec2(12.,480.+18.),vec2(50.,88.)));
#endif
#ifdef LT
bool f=wp.y>230.;vec3 m=f?(L2*vec4(wp,1.)).xyz*.5+.5:sp.xyz/sp.w*.5+.5;if(any(lessThan(m,vec3(0)))||any(greaterThan(m,vec3(1))))return 1.;float r=f?8.:11.5;vec2 z=vec2(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))),fract(52.98*fract(dot(gl_FragCoord.yx,vec2(.0671,.00584)))));
for(int i=-2;i<2;i++)for(int j=-2;j<2;j++){vec3 p=vec3(m.xy+(vec2(i,j)+z)*2.*r/2048.,m.z-.002);a+=f?texture(sh2,p):texture(sh,p);}return a/16.;
#else
vec3 c=sp.xyz/sp.w*.5+.5,e=(L2*vec4(wp,1.)).xyz*.5+.5;for(int i=-3;i<=3;i++)for(int j=-3;j<=3;j++){vec2 k=vec2(i,j)+vec2(bh(gl_FragCoord.xy),bh(gl_FragCoord.yx+37.))-.5;vec3 p=vec3(c.xy+k*13./2048.,c.z-.001),q=vec3(e.xy+k*9./2048.,e.z-.001);
 a+=min(any(lessThan(p,vec3(0)))||any(greaterThan(p,vec3(1)))?1.:texture(sh,p),any(lessThan(q,vec3(0)))||any(greaterThan(q,vec3(1)))?1.:texture(sh2,q));}return a/49.;
#endif
}
void main(){vec3 N=normalize(wn),V=normalize(eye-wp);if(dot(N,V)<0.&&type!=5.)N=-N;
 if(type==5.){float d=length(wp.xy-vec2(0.,170.))/820.,s=soft();o=vec4(mix(vec3(.665,.66,.64)*(1.+.018*(vn(wp*.9)-.5))*mix(vec3(.60,.615,.64),vec3(1.),s),bgd(),smoothstep(.40,1.,d)),1.);return;}
 vec3 c=col;float ro=mat.x,f0=mat.y,me=mat.z,ao=1.;vec3 em=vec3(0);
 if(mat.w>0.){float s=mat.w,k=
#ifdef WK
0.*
#endif
clamp(1.-length(fwidth(lp))*s*.7,0.,1.);if(k>0.){vec3 g=vec3(vn(lp*s),vn(lp*s+17.),vn(lp*s+41.))-.5;N=normalize(N+g*.2*k);}}
 if(type==6.){vec3 x=steel(N,V,shadow(N));x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);o=vec4(pow(clamp(x,0.,1.),vec3(1./2.2)),1.);return;}
 if(type==7.){float w=length(fwidth(lp)),k=clamp(1.25-w*.9,0.,1.),n=vn(lp*1.6),e=vn(lp*.7+9.);c=mix(c*1.1,c*(.6+.9*n)+vec3(.012)*smoothstep(.66,.88,n)*smoothstep(.25,.7,e),k);ro=mix(ro,ro+.25*n,k);N=normalize(N+(vec3(n,vn(lp*1.6+19.),e)-.5)*.16*k);
  c*=.5;em=room(normalize(reflect(-V,normalize(wn))+(lp-vec3(0.,0.,130.))*vec3(.005,0.,.009)))*vec3(.02);}   // 표적판: 검은색에 주변 빛이 은은하게 비친다(사용자 지시 2027-01-02)
 if(type==2.){vec2 q=lp.xy/1.15;vec2 r=vec2(1.,1.7320508),hh=r*.5;vec2 a=mod(q,r)-hh,b=mod(q-hh,r)-hh;float d=min(length(a),length(b));float hole=1.-smoothstep(.33,.40,d);float k=clamp(1.3-length(fwidth(q))*1.1,0.,1.);hole=mix(.45,hole,k);c=mix(c*1.1,vec3(.002),hole);ao=1.-hole*.92;}
 if(type==3.||type==4.){if(dot(normalize(ln),tn)>.55){vec3 d=lp-to;vec2 uv=vec2(dot(d,tu),dot(d,tv));if(uv.x>=0.&&uv.x<=1.&&uv.y>=0.&&uv.y<=1.){vec4 t=texture(tex,vec2(uv.x,1.-uv.y));vec3 tc=pow(t.rgb,vec3(2.2));c=mix(c,tc*(type==4.?.25:1.),t.a);if(type==4.)em=tc*emi;}}}
 float s=shadow(N),nl=max(dot(N,LD),0.)*s;vec3 R=reflect(-V,N);float nv=max(dot(N,V),.001);vec3 F0=mix(vec3(f0),c,me);vec3 F=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);
 vec3 H=normalize(LD+V);float a=ro*ro,a2=a*a,dn=max(dot(N,H),0.);float D=a2/(3.1416*pow(dn*dn*(a2-1.)+1.,2.));
 float occ=mix(.55,1.,s)*ao;vec3 dif=c*(1.-me)*(mix(vec3(.46,.455,.44),vec3(.98,1.01,1.06),N.z*.5+.5)*occ+nl*vec3(.60,.61,.62)+.28*nv)*mix(1.,.5,smoothstep(.02,.2,dot(c,vec3(.33))));   // 밝은 재질은 노출을 낮춰 하얗게 날아가지 않게 한다(2027-01-02)

 vec3 spc=env(R,ro)*F*occ*mix(.9,1.,s)+F*min(D*.25,9.)*nl*.35*ao;vec3 x=dif+spc+em+glow;
 x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);o=vec4(pow(clamp(x,0.,1.),vec3(1./2.2)),alpha);if(alpha<1.)o.a=clamp(alpha+.13*pow(1.-nv,3.)+min(dot(spc,vec3(.10)),.5)+dot(glow,vec3(.3)),0.,1.);}`;
const prog=(v,f)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));const u={};for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const a=gl.getActiveUniform(p,i);u[a.name]=gl.getUniformLocation(p,a.name)}return{p,u}};
const P=prog(VS,FS),PS=prog(`#version 300 es
precision highp float;layout(location=0)in vec3 p;uniform mat4 L,G;uniform float Q;void main(){gl_Position=L*G*vec4(p*Q,1.);}`,`#version 300 es
precision highp float;void main(){}`);
const PB=prog(`#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,1.,1.);}`,`#version 300 es
precision highp float;out vec4 o;${BGF}
void main(){o=vec4(bgd(),1.);}`),PC=prog(`#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,1.,1.);}`,`#version 300 es
precision highp float;uniform vec2 scr;uniform sampler2D tex;out vec4 o;void main(){o=texture(tex,gl_FragCoord.xy/scr);}`),bvao=gl.createVertexArray();
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer,buf=(t,d)=>{const b=gl.createBuffer();gl.bindBuffer(t,b);gl.bufferData(t,d,gl.STATIC_DRAW);return b};
const mesh=M=>{const pos=new Int16Array(b64(M.pos)),idx=new Uint32Array(b64(M.idx)),vao=gl.createVertexArray();gl.bindVertexArray(vao);buf(gl.ARRAY_BUFFER,pos);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,false,0,0);buf(gl.ARRAY_BUFFER,new Int8Array(b64(M.nrm)));gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.BYTE,true,0,0);buf(gl.ELEMENT_ARRAY_BUFFER,idx);gl.bindVertexArray(null);return{pos,idx,vao,q:M.q}};
const C=mesh(CT),T=mesh(TG),CB=CT.bodies.map(b=>({...b})),TB=TG.bodies.map(b=>({...b})),TX=[-225,-75,75,225],TY=480;
const gvao=gl.createVertexArray();gl.bindVertexArray(gvao);buf(gl.ARRAY_BUFFER,new Float32Array([-1700,-1500,0,0,0,1,1700,-1500,0,0,0,1,1700,1900,0,0,0,1,-1700,1900,0,0,0,1]));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);gl.bindVertexArray(null);
const smap=()=>{const t=gl.createTexture(),f=gl.createFramebuffer();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,SZ,SZ);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,t,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);gl.bindFramebuffer(gl.FRAMEBUFFER,null);return{t,f}},S1=smap(),S2=smap();
// 그림자는 같은 묶음의 이어진 부품을 한 번에 그린다. 케이스는 불투명하다
const runs=B=>{const R=[];for(const b of B){const l=R[R.length-1];if(l&&l.g===b.g&&l.i+l.c===b.i)l.c+=b.c;else R.push({g:b.g,i:b.i,c:b.c})}return R},CR=runs(CB),TR=runs(TB);
// ---- 재질. mat: 거칠기, 반사, 금속, 표면 알갱이 ----
const MAT={res:[.42,.045,0,2.4],cap:[.36,.045,0,0],top:[.42,.045,0,2.2],mt:[.3,.5,1,0],std:[.45,.045,0,0],lcd:[.12,.015,0,0],dig:[.4,.04,0,0],rub:[.75,.03,0,3],pad:[.36,.03,0,0],st:[.46,.045,0,0]};
for(const b of[...CB,...TB]){b.mat=MAT[b.k];b.ty=b.k==='top'?3:b.k==='st'?6:b.k==='pad'?7:b.k==='lcd'?4:0;if(b.k==='st')b.col=b.col.map(v=>v*.34);if(b.k==='res')b.col=b.col.map(v=>v*.62);if(b.k==='cap'||b.k==='top')b.col=b.col.map(v=>v*.8)}
// ---- 기기 화면: 엔진의 RGB565 버퍼를 그대로 그래픽 메모리에 올린다 ----
const lt=gl.createTexture(),an=gl.getExtension('EXT_texture_filter_anisotropic'),[lx,ly,lw,lh]=CT.lcd;let seen=-1;
// ---- 키 글자: 모양으로 만들지 않고 그림으로 그려 키 윗면에 입힌다. 글자마다 정해진 네모 자리에 꼭 맞춘다 ----
const KT=CT.lab.map((L,i)=>{const[x0,x1,y0,y1]=CT.caps[i],[kx,ky]=CT.keys[i],S=20,c=document.createElement('canvas'),g=c.getContext('2d');c.width=Math.round((x1-x0)*S);c.height=Math.round((y1-y0)*S);g.scale(S,S);g.translate(kx-x0,y1-ky);g.fillStyle=g.strokeStyle='#1d2530';g.lineJoin='round';
 for(const[s,a,b,d,e]of L){if(a===undefined){const k='urdl'.indexOf(s)*Math.PI/2;g.save();g.translate(0,-6.35);g.rotate(k);g.beginPath();const P=[[0,-4.6],[4.65,3.15],[-4.65,3.15]];for(let j=0;j<3;j++){const p=P[j],q=P[(j+2)%3],r=P[(j+1)%3],u=Math.atan2(p[1]-q[1],p[0]-q[0])-Math.PI/2,v=Math.atan2(r[1]-p[1],r[0]-p[0])-Math.PI/2;g.arc(p[0],p[1],.8,u,v)}g.closePath();g.lineWidth=.72;g.stroke();g.restore();continue}
  g.save();g.font='700 100px Arial,Helvetica,sans-serif';const m=g.measureText(s),w=m.actualBoundingBoxLeft+m.actualBoundingBoxRight,h=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent,k=Math.min((b-a)/w,(e-d)/h);g.translate((a+b)/2,-(d+e)/2);g.scale(s.length>1?(b-a)/w:k,s.length>1?(e-d)/h:k);g.fillText(s,(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);g.lineWidth=s==='←'?8:s.length>1?2:4;g.strokeText(s,(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);g.restore()}
 const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);if(an)gl.texParameterf(gl.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,8);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);return{t,o:[x0,y0,0],u:[1/(x1-x0),0,0],v:[0,1/(y1-y0),0]}});
const screen=()=>{const s=io.stamp();if(s===seen)return false;seen=s;gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,lt);gl.pixelStorei(gl.UNPACK_ALIGNMENT,2);if(!lt.ok){lt.ok=1;gl.texStorage2D(gl.TEXTURE_2D,Math.floor(Math.log2(Math.max(io.W,io.H)))+1,gl.RGB565,io.W,io.H)}gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,io.W,io.H,gl.RGB,gl.UNSIGNED_SHORT_5_6_5,io.fb);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);if(an)gl.texParameterf(gl.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,8);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);return true};
// ---- 움직임 ----
const D2R=Math.PI/180,on0=io.on(),N19=CT.keys.length,st={lid:on0?1:0,pw:on0?1:0,k:Array(N19).fill(0),g:Array(N19).fill(0),t:[0,1,2,3].map(i=>io.up(i)?1:0),v:io.vol()},go={lid:st.lid};let X={};
const ease=t=>t*t*(3-2*t);
const pose=()=>{const B=tr(0,0,CT.z),L=mul(B,rotX(-ease(st.lid)*CT.open*D2R,...CT.hinge));X={base:B,lid:L,pw:mul(B,rotZ(-st.pw*Math.atan(1.6/8.7),...CT.pw)),vol:mul(B,rotZ((50-st.v)*3*D2R,...CT.vol))};st.k.forEach((v,i)=>X['k'+i]=tr(0,0,CT.z-3.2*v));
 TX.forEach((x,i)=>{const b=tr(x,TY,TG.z),u=st.t[i];X['t'+i+'b']=X['t'+i+'s']=b;X['t'+i+'p']=mul(b,rotX(-(1-(io.up(i)?ease(u):1-(1-u)*(1-u)))*TG.open*D2R,...TG.hinge))})};
// ---- 카메라 ----
const VW={all:[-84,29,1500,[0,235,66]],home:[-62,32,560,[0,35,66]],use:[-90,46,560,[0,45,80]]},H=()=>cv.clientHeight||1,Wd=()=>cv.clientWidth||1,cover=()=>io.cover();
const fit=()=>{const[x,y]=cover(),a=Wd()/H();return Math.max(.86,1.02/(a*(1-x)),.94/(1-y))},cam={a:0,e:0,d:1,t:[0,0,0]};let fly=null,dirty=1;
const view=k=>{const v=VW[k],f=fit();let da=(v[0]*D2R-cam.a)%(2*Math.PI);if(da>Math.PI)da-=2*Math.PI;if(da<-Math.PI)da+=2*Math.PI;fly={t:0,s:{...cam,t:[...cam.t]},da,e:v[1]*D2R,d:v[2]*f,p:v[3]};dirty=1};
let VP=I(),eye=[0,0,0];const camera=()=>{const c=Math.cos(cam.e),s=Math.sin(cam.e);eye=[cam.t[0]+cam.d*c*Math.cos(cam.a),cam.t[1]+cam.d*c*Math.sin(cam.a),cam.t[2]+cam.d*s];const pr=persp(30*D2R,Wd()/H(),10,6000),[sx,sy]=cover();pr[8]=sx;pr[9]=-sy*.9;VP=mul(pr,look(eye,cam.t,[-s*Math.cos(cam.a),-s*Math.sin(cam.a),c]))};
// ---- 그리기 ----
// 배경 그림을 절반 크기로 한 번 그려 3번 자리에 둔다
const bfb=gl.createFramebuffer();let bt=null;const bake=(w,h)=>{if(bt)gl.deleteTexture(bt);bt=gl.createTexture();const a=Math.max(1,w>>1),b=Math.max(1,h>>1);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,bt);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,a,b);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 gl.bindFramebuffer(gl.FRAMEBUFFER,bfb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,bt,0);gl.viewport(0,0,a,b);gl.disable(gl.DEPTH_TEST);gl.useProgram(PB.p);gl.uniform2f(PB.u.scr,a,b);gl.bindVertexArray(bvao);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindFramebuffer(gl.FRAMEBUFFER,null)};
const LD=nrm([-.42,-.48,.95]),LM=mul(ortho(230,50,900),look([LD[0]*450,LD[1]*450+40,LD[2]*450+60],[0,40,60],[0,1,0])),LM2=mul(ortho(420,100,1700),look([LD[0]*800,LD[1]*800+TY,LD[2]*800+60],[0,TY,60],[0,1,0])),GLOW=[.10,.52,.95],NO=[0,0,0];let sg1='',sg2='';   // 그림자 지도는 그림자를 만드는 것이 움직였을 때만 다시 그린다. LT 에서는 키와 볼륨의 그림자 변화를 무시한다
const draw=()=>{const dpr=ratio(),w=Math.max(1,Math.round(Wd()*dpr)),h=Math.max(1,Math.round(H()*dpr));if(cv.width!==w||cv.height!==h||!bt){cv.width=w;cv.height=h;bake(w,h)}camera();pose();const on=io.on();
 gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.viewport(0,0,SZ,SZ);gl.useProgram(PS.p);const sh=(f,L,m,R,pre)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.clear(gl.DEPTH_BUFFER_BIT);gl.uniformMatrix4fv(PS.u.L,false,L);gl.uniform1f(PS.u.Q,m.q);gl.bindVertexArray(m.vao);for(const p of pre)for(const b of R){gl.uniformMatrix4fv(PS.u.G,false,X[p+b.g]);gl.drawElements(gl.TRIANGLES,b.c,gl.UNSIGNED_INT,b.i*4)}},TP=['t0','t1','t2','t3'];
 const a1=st.lid+(LT?'':'/'+st.k+'/'+st.pw+'/'+st.v),a2=''+st.t;if(!WK&&a1!==sg1){sg1=a1;sh(S1.f,LM,C,CR,[''])}if(!WK&&a2!==sg2){sg2=a2;sh(S2.f,LM2,T,TR,TP)}
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(PC.p);gl.uniform2f(PC.u.scr,w,h);gl.uniform1i(PC.u.tex,3);gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(bvao);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);const u=P.u;gl.useProgram(P.p);gl.uniform2f(u.scr,w,h);gl.uniformMatrix4fv(u.VP,false,VP);gl.uniformMatrix4fv(u.L,false,LM);gl.uniformMatrix4fv(u.L2,false,LM2);gl.uniform3fv(u.eye,eye);gl.uniform3fv(u.LD,LD);gl.uniform1i(u.tex,0);gl.uniform1i(u.sh,1);gl.uniform1i(u.sh2,2);gl.uniform1i(u.bgt,3);gl.uniform1f(u.wide,1);
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,S1.t);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,S2.t);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,lt);
 const set=(G,q,type,col,mat,al,gw)=>{gl.uniformMatrix4fv(u.G,false,G);gl.uniform1f(u.Q,q);gl.uniform1f(u.type,type);gl.uniform3fv(u.col,col);gl.uniform4fv(u.mat,mat);gl.uniform1f(u.alpha,al);gl.uniform3fv(u.glow,gw)};
 if(eye[2]>1){set(I(),1,5,[1,1,1],[1,0,0,0],1,NO);gl.bindVertexArray(gvao);gl.drawArrays(gl.TRIANGLE_FAN,0,4)}
 const one=(m,b,p)=>{const d=b.k==='dig';set(X[p+b.g],m.q,b.ty,d&&!on?[.05,.02,.02]:b.col,b.mat,1,d&&on?[2.6,.07,.03]:b.k==='cap'?GLOW.map(v=>v*.45*st.g[+b.g.slice(1)]):NO);if(b.k==='lcd'){gl.uniform3f(u.to,lx,ly+lh,0);gl.uniform3f(u.tu,1/lw,0,0);gl.uniform3f(u.tv,0,-1/lh,0);gl.uniform3f(u.tn,0,0,-1);gl.uniform1f(u.emi,on?.95:0);gl.bindTexture(gl.TEXTURE_2D,lt)}else if(b.ty===3){const k=KT[+b.g.slice(1)];gl.uniform3fv(u.to,k.o);gl.uniform3fv(u.tu,k.u);gl.uniform3fv(u.tv,k.v);gl.uniform3f(u.tn,0,0,1);gl.bindTexture(gl.TEXTURE_2D,k.t)}gl.drawElements(gl.TRIANGLES,b.c,gl.UNSIGNED_INT,b.i*4)};
 gl.bindVertexArray(T.vao);for(const p of TP)for(const b of TB)one(T,b,p);gl.uniform1f(u.wide,0);
 gl.bindVertexArray(C.vao);for(const b of CB)one(C,b,'');gl.bindVertexArray(null);if(!fen)sent()};
// ---- 집기: 누를 수 있는 것만 본다 ----
const inv=m=>{const r=I();for(let i=0;i<3;i++)for(let j=0;j<3;j++)r[j*4+i]=m[i*4+j];for(let i=0;i<3;i++)r[12+i]=-(r[i]*m[12]+r[4+i]*m[13]+r[8+i]*m[14]);return r};
const ray=(x,y)=>{const f=nrm(sub(cam.t,eye)),s=Math.sin(cam.e),c=Math.cos(cam.e),up=[-s*Math.cos(cam.a),-s*Math.sin(cam.a),c],r=cross(f,up),k=Math.tan(15*D2R),[sx,sy]=cover(),nx=(x/Wd()*2-1+sx)*k*Wd()/H(),ny=(1-y/H()*2-sy*.9)*k;return nrm(f.map((v,i)=>v+r[i]*nx+up[i]*ny))};
const cast=(L,D)=>{let best=1e9,hit=null;for(const[m,b,g]of L){const{pos,idx,q}=m,M=inv(X[g]),o=ap(M,eye),d=sub(ap(M,eye.map((v,i)=>v+D[i])),o);let t0=0,t1=best;for(let i=0;i<3;i++){let a=(b.lo[i]-.1-o[i])/d[i],c=(b.hi[i]+.1-o[i])/d[i];if(a>c)[a,c]=[c,a];t0=Math.max(t0,a);t1=Math.min(t1,c)}if(t0>t1)continue;
  for(let i=b.i;i<b.i+b.c;i+=3){const A=idx[i]*3,B=idx[i+1]*3,E=idx[i+2]*3,ax=pos[A]*q,ay=pos[A+1]*q,az=pos[A+2]*q,e1=[pos[B]*q-ax,pos[B+1]*q-ay,pos[B+2]*q-az],e2=[pos[E]*q-ax,pos[E+1]*q-ay,pos[E+2]*q-az],p=cross(d,e2),det=dot(e1,p);if(Math.abs(det)<1e-9)continue;const tv=[o[0]-ax,o[1]-ay,o[2]-az],U=dot(tv,p)/det;if(U<0||U>1)continue;const w=cross(tv,e1),W=dot(d,w)/det;if(W<0||U+W>1)continue;const t=dot(e2,w)/det;if(t>0&&t<best){best=t;hit={k:b.k,g,p:[0,1,2].map(j=>o[j]+d[j]*t)}}}}return hit&&{...hit,t:best}};
const pick=(x,y)=>{pose();const D=ray(x,y),op=st.lid>.5,L=CB.filter(b=>op&&(b.g[0]==='k'||b.k==='lcd')||b.g==='pw'||b.g==='vol').map(b=>[C,b,b.g]),h=cast(L,D);if(h)return h;const c=cast(CB.filter(b=>b.g==='lid').map(b=>[C,b,'lid']),D),t=cast(TX.flatMap((_,i)=>TB.map(b=>[T,b,'t'+i+b.g])),D);return c&&t?c.t<t.t?c:t:c||t};
const num=h=>+h.g.slice(1),tno=h=>/^t\d/.test(h.g)?+h.g[1]:-1,isKey=h=>/^k\d/.test(h.g),uv=h=>[(h.p[0]-lx)/lw*io.W,(h.p[1]-ly)/lh*io.H];
const pts=new Map;let dn=null,mv=0;const drop=()=>{if(!dn)return;if(dn.m==='key')io.keyUp(dn.k);if(dn.m==='lcd')io.lcdUp()};
const lid=v=>{go.lid=v;view('all')};
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);fly=null;if(pts.size===1){mv=0;const h=e.button?null:pick(e.clientX,e.clientY);dn={h,b:e.button,m:'orbit'};if(h){if(isKey(h)){dn.m='key';dn.k=num(h);io.keyDown(dn.k)}else if(h.k==='lcd'){dn.m='lcd';io.lcdDown(...uv(h))}else if(h.g==='vol')dn.m='vol'}}else{drop();if(dn)dn.m='pinch'}});
const pan=(x,y)=>{const s=cam.d*2*Math.tan(15*D2R)/H(),a=cam.a,se=Math.sin(cam.e),ce=Math.cos(cam.e),r=[-Math.sin(a),Math.cos(a),0],u=[-se*Math.cos(a),-se*Math.sin(a),ce];cam.t=cam.t.map((v,i)=>v-(r[i]*x-u[i]*y)*s)},far=d=>cam.d=Math.min(2800,Math.max(110,d));let hov=0;
cv.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p){const n=performance.now();if(e.pointerType==='mouse'&&!fly&&n-hov>70){hov=n;cv.classList.toggle('hit',!!pick(e.clientX,e.clientY))}return}const dx=e.clientX-p[0],dy=e.clientY-p[1];
 if(pts.size===2){const o=[...pts.entries()].find(v=>v[0]!==e.pointerId)[1],a=Math.hypot(p[0]-o[0],p[1]-o[1]),b=Math.hypot(e.clientX-o[0],e.clientY-o[1]);if(b>5)far(cam.d*a/b);pan(dx/2,dy/2)}
 else if(dn&&dn.m==='vol')io.setVol(io.vol()+(dx-dy)*.5);else if(dn&&dn.m==='orbit'){mv+=Math.abs(dx)+Math.abs(dy);if(dn.b===2||e.shiftKey)pan(dx,dy);else{cam.a-=dx*.0065;cam.e=Math.max(-89*D2R,Math.min(89*D2R,cam.e+dy*.0065))}}p[0]=e.clientX;p[1]=e.clientY;dirty=1});
const end=e=>{if(!pts.delete(e.pointerId)||pts.size||!dn)return;const d=dn;drop();dn=null;if(e.type==='pointercancel'||d.m!=='orbit'||mv>6||d.b)return;if(!d.h)return io.blank&&io.blank();const i=tno(d.h);if(d.h.g==='pw')io.power(!io.on());else if(i>=0)io.hit(i);else if(d.h.g==='lid')lid(go.lid?0:1)};
cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);cv.addEventListener('contextmenu',e=>e.preventDefault());cv.addEventListener('wheel',e=>{e.preventDefault();fly=null;far(cam.d*Math.exp(e.deltaY*.0011));dirty=1},{passive:false});
// ---- 한 장 ----
let last=0;const step=(o,k,g,r)=>{if(o[k]===g)return false;o[k]=g>o[k]?Math.min(g,o[k]+r):Math.max(g,o[k]-r);return true};
const frame=n=>{if(LT&&n-last<(WK?48:30)||!gate())return;const dt=Math.min(.25,(n-last)/1000);last=n;const on=io.on();let m=screen();m=step(st,'lid',go.lid,dt/1.1)||m;m=step(st,'pw',on?1:0,dt/.08)||m;m=step(st,'v',io.vol(),dt*300)||m;
 for(let i=0;i<N19;i++){m=step(st.k,i,io.held(i)?1:0,dt/.06)||m;const g=io.led(i);m=step(st.g,i,g,g>st.g[i]?1:dt/.45)||m}for(let i=0;i<4;i++){const g=io.up(i)?1:0;m=step(st.t,i,g,dt/(g?.3:.24))||m}
 if(fly){fly.t=Math.min(1,fly.t+dt/.6);const q=ease(fly.t),s=fly.s;cam.a=s.a+fly.da*q;cam.e=s.e+(fly.e-s.e)*q;cam.d=s.d+(fly.d-s.d)*q;cam.t=s.t.map((v,i)=>v+(fly.p[i]-v)*q);if(fly.t===1)fly=null;m=true}
 if(m||dirty){dirty=0;draw()}};
{const v=VW.all;Object.assign(cam,{a:v[0]*D2R,e:v[1]*D2R,d:v[2]*fit(),t:[...v[3]]})}
return{frame,lid,view,opened:()=>st.lid===1&&go.lid===1,touch:()=>{dirty=1},dispose:()=>{dead=true;const x=gl.getExtension('WEBGL_lose_context');if(x)x.loseContext();cv.width=cv.height=1},dbg:{LT,get qy(){return qy},cam,st,go,pick,draw,project:p=>{const v=[0,1,2,3].map(i=>VP[i]*p[0]+VP[4+i]*p[1]+VP[8+i]*p[2]+VP[12+i]);return[(v[0]/v[3]+1)/2*Wd(),(1-v[1]/v[3])/2*H()]},get X(){return X}}};
};

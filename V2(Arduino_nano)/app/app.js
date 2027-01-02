// 3D 그림. panel.js가 3D를 켤 때만 불러 START3D를 부르고, 끌 때 dispose로 모두 내려놓는다
window.START3D=(A,cv)=>{'use strict';
// 그래픽 부담 단계. LT: 손가락으로 쓰는 기기, WK: 그중 메모리가 4GB 이하이거나 3D를 보다가 꺼진 적이 있는 구형 기기(그림자 지도와 가장자리 다듬기를 아예 쓰지 않는다). 시험할 때는 주소 뒤에 ?lite, ?weak
const bad=()=>{try{return!!localStorage.getItem('env3dBad')}catch{return false}},WK=/[?&]weak/.test(location.search)||matchMedia('(pointer:coarse)').matches&&((navigator.deviceMemory||8)<=4||bad()),LT=WK||matchMedia('(pointer:coarse)').matches||/[?&]lite/.test(location.search);
const {$,S,held,msg,audio,sw,shot,kd,ku,setVol}=A,M=window.MODEL,gl=cv.getContext('webgl2',{antialias:!WK});
if(!gl)throw Error('WebGL2 없음');
// ---- 가벼운 그리기(사용자 지적 2027-01-02: 구형 태블릿이 그래픽 부담으로 멈추고 재부팅됨) ----
// 손가락으로 쓰는 기기(LT)는 화소 수, 그림자 지도, 셰이더를 줄이고 1초에 30장까지만 그린다. 모든 기기에서 앞 장면이 끝나야 다음 장면을 보내고(gate), 그래도 느리면 화소 수(qy)를 더 낮춘다
const SZ=WK?4:LT?1024:2048;let fen=null,late=0,slow=0,qy=1,dead=false;
const gate=()=>{if(dead||gl.isContextLost())return false;if(!fen)return true;if(gl.getSyncParameter(fen,gl.SYNC_STATUS)===gl.UNSIGNALED&&late<90){late++;return false}gl.deleteSync(fen);fen=null;slow=late>3?slow+1:Math.max(0,slow-1);late=0;if(slow>2&&qy>.45){qy*=.8;slow=0;dirty=1}return true};
const sent=()=>{fen=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush()},ratio=()=>Math.min(devicePixelRatio||1,2,LT?Math.sqrt((WK?6e5:1.1e6)/(Wd()*H())):9)*qy;
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();if(!dead){dead=true;A.lost()}});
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
in vec3 wp,wn,lp,ln;in vec4 sp;out vec4 o;uniform vec3 eye,col,LD,to,tu,tv,tn;uniform vec4 mat;uniform float type,alpha,emi;uniform sampler2D tex,bgt;uniform sampler2DShadow sh,sh2;uniform mat4 L2;uniform float wide;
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
 vec3 n=normalize(N+t*(q*.10+cl*.10)),R=reflect(-V,n);R=normalize(R+(wp-vec3(0.,385.,60.))*vec3(.0011,.0032,.0035));
 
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
return min(bx(vec2(0.,2.)+vec2(18.,20.),vec2(64.,46.)),bx(vec2((clamp(floor(wp.x/150.),-2.,1.)+.5)*150.,0.)+vec2(12.,385.+18.),vec2(50.,88.)));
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
 if(type==7.){float w=length(fwidth(lp)),k=clamp(1.25-w*.9,0.,1.),n=vn(lp*1.6),e=vn(lp*.7+9.);c=mix(c*1.5,c*(.6+.9*n)+vec3(.075)*smoothstep(.66,.88,n)*smoothstep(.25,.7,e),k);ro=mix(ro,ro+.25*n,k);N=normalize(N+(vec3(n,vn(lp*1.6+19.),e)-.5)*.16*k);}
 if(type==2.){vec2 q=lp.xy/1.15;vec2 r=vec2(1.,1.7320508),hh=r*.5;vec2 a=mod(q,r)-hh,b=mod(q-hh,r)-hh;float d=min(length(a),length(b));float hole=1.-smoothstep(.33,.40,d);float k=clamp(1.3-length(fwidth(q))*1.1,0.,1.);hole=mix(.45,hole,k);c=mix(c*1.1,vec3(.002),hole);ao=1.-hole*.92;}
 if(type==3.||type==4.){if(dot(normalize(ln),tn)>.55){vec3 d=lp-to;vec2 uv=vec2(dot(d,tu),dot(d,tv));if(uv.x>=0.&&uv.x<=1.&&uv.y>=0.&&uv.y<=1.){vec4 t=texture(tex,vec2(uv.x,1.-uv.y));vec3 tc=pow(t.rgb,vec3(2.2));c=mix(c,tc*(type==4.?.25:1.),t.a);if(type==4.)em=tc*emi;}}}
 float s=shadow(N),nl=max(dot(N,LD),0.)*s;vec3 R=reflect(-V,N);float nv=max(dot(N,V),.001);vec3 F0=mix(vec3(f0),c,me);vec3 F=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);
 vec3 H=normalize(LD+V);float a=ro*ro,a2=a*a,dn=max(dot(N,H),0.);float D=a2/(3.1416*pow(dn*dn*(a2-1.)+1.,2.));
 float occ=mix(.55,1.,s)*ao;vec3 dif=c*(1.-me)*(mix(vec3(.46,.455,.44),vec3(.74,.76,.80),N.z*.5+.5)*occ+nl*vec3(.48,.49,.50)+.16*nv);
 vec3 spc=env(R,ro)*F*occ*mix(.9,1.,s)+F*min(D*.25,9.)*nl*.35*ao;vec3 x=dif+spc+em;
 x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);o=vec4(pow(clamp(x,0.,1.),vec3(1./2.2)),alpha);if(alpha<1.)o.a=clamp(alpha+dot(spc,vec3(.16)),0.,1.);}`;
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
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer,pos=new Int16Array(b64(M.pos)),nor=new Int8Array(b64(M.nrm)),idx=new Uint32Array(b64(M.idx)),Q=M.q;
const buf=(t,d,u=gl.STATIC_DRAW)=>{const b=gl.createBuffer();gl.bindBuffer(t,b);gl.bufferData(t,d,u);return b};
const vao=gl.createVertexArray();gl.bindVertexArray(vao);buf(gl.ARRAY_BUFFER,pos);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,false,0,0);buf(gl.ARRAY_BUFFER,nor);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.BYTE,true,0,0);buf(gl.ELEMENT_ARRAY_BUFFER,idx);
// 케이블과 바닥
const WN=7,SEG=24,RD=8,wv=new Float32Array(WN*(SEG+1)*RD*6),wi=[];for(let w=0;w<WN;w++)for(let s=0;s<SEG;s++)for(let r=0;r<RD;r++){const o=w*(SEG+1)*RD,a=o+s*RD+r,b=o+s*RD+(r+1)%RD,c=a+RD,d=b+RD;wi.push(a,b,c,b,d,c)}
const wvao=gl.createVertexArray();gl.bindVertexArray(wvao);const wb=buf(gl.ARRAY_BUFFER,wv,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);buf(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(wi));
const gvao=gl.createVertexArray();gl.bindVertexArray(gvao);buf(gl.ARRAY_BUFFER,new Float32Array([-1500,-1300,0,0,0,1,1500,-1300,0,0,0,1,1500,1700,0,0,0,1,-1500,1700,0,0,0,1]));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);gl.bindVertexArray(null);
const sm=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,sm);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,SZ,SZ);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,sm,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
// ---- 뒤에 세운 타겟 4개(target.js, V2 타겟의 겉모양) ----
const TG=window.TARGET,TP=new Int16Array(b64(TG.pos)),TI=new Uint32Array(b64(TG.idx)),TX=[-225,-75,75,225],TY=385;
const tvao=gl.createVertexArray();gl.bindVertexArray(tvao);buf(gl.ARRAY_BUFFER,TP);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.SHORT,false,0,0);buf(gl.ARRAY_BUFFER,new Int8Array(b64(TG.nrm)));gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.BYTE,true,0,0);buf(gl.ELEMENT_ARRAY_BUFFER,TI);gl.bindVertexArray(null);
for(const b of TG.bodies){const[r,g]=b.col;b.ty=r>.4&&r<.5&&g>.44?6:b.b==='p'&&r<.1?7:0;const m=r>.5&&r<.7&&Math.abs(r-g)<.03;b.mat=b.r?[.7,.03,0,r>.5?0:3]:m?[.3,.5,1,0]:b.b==='p'&&r<.1?[.5,.045,0,0]:[.46,.045,0,0];b.col=b.col.map(v=>v*(r<.1?.25:r<.5&&r>.4&&!m?.34:m?.8:1))}
const sm2=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,sm2);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,SZ,SZ);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
const fb2=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb2);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,sm2,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
// ---- 그림 ----
const KF='"Malgun Gothic","Apple SD Gothic Neo",sans-serif',aniso=gl.getExtension('EXT_texture_filter_anisotropic');
const todo=new Set,mk=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const t={c,t:gl.createTexture(),f,up(){todo.add(t)},put(){f(c.getContext('2d'),w,h,c);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t.t);if(!t.ok){t.ok=1;gl.texStorage2D(gl.TEXTURE_2D,Math.floor(Math.log2(Math.max(w,h)))+1,gl.RGBA8,w,h)}gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,8);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE)}};t.up();return t};
const logo=(g,x,y,s,c)=>{g.save();g.translate(x,y);g.scale(s,s);g.strokeStyle=g.fillStyle=c;g.lineWidth=7;g.lineJoin='miter';g.beginPath();g.moveTo(-20,-42);g.lineTo(-50,-42);g.lineTo(-30,-6);g.moveTo(20,-42);g.lineTo(50,-42);g.lineTo(30,-6);g.moveTo(-24,4);g.lineTo(0,46);g.lineTo(24,4);g.stroke();
 g.beginPath();g.moveTo(-28,-30);g.lineTo(-12,2);g.moveTo(-4,-30);g.lineTo(6,-10);g.moveTo(-18,-14);g.lineTo(2,-14);g.moveTo(-2,8);g.lineTo(2,16);g.moveTo(10,-30);g.lineTo(2,-14);g.moveTo(2,18);g.lineTo(28,-30);g.stroke();g.restore()};
const sq=(g,s,x,y,k,f)=>{g.save();g.translate(x,y);g.transform(1,0,-k,1,0,0);g.font=f;g.fillText(s,0,0);g.restore()};
const tTop=mk(1896,1016,(g,w,h)=>{g.fillStyle='#14171a';g.fillRect(0,0,w,h);g.lineWidth=9;g.strokeStyle='#1e2327';for(let x=-h;x<w;x+=30){g.beginPath();g.moveTo(x,h);g.lineTo(x+h,0);g.stroke()}
 g.fillStyle='#22272b';g.beginPath();g.moveTo(240,360);g.lineTo(470,250);g.lineTo(560,330);g.lineTo(700,190);g.lineTo(780,560);g.lineTo(470,560);g.closePath();g.fill();g.strokeStyle='#8d959b';g.lineWidth=3;g.beginPath();g.arc(930,330,235,-1.9,.75);g.stroke();for(let i=0;i<30;i++){const a=-1.9+i*.09;g.beginPath();g.moveTo(930+222*Math.cos(a),330+222*Math.sin(a));g.lineTo(930+(i%5?236:250)*Math.cos(a),330+(i%5?236:250)*Math.sin(a));g.stroke()}
 g.textAlign='center';g.fillStyle='#eef1f3';logo(g,930,250,2.75,'#eef1f3');sq(g,'HOLY WARRIOR',930,520,.18,'900 104px "Arial Black",Impact,Arial');sq(g,'COMBAT READY COMBAT PROVEN',930,578,.1,'600 46px Arial');
 g.fillStyle='#6f6f75';g.fillRect(110,660,1380,118);g.strokeStyle='#eef1f3';g.lineWidth=5;g.beginPath();g.moveTo(110,632);g.lineTo(1790,632);g.moveTo(110,805);g.lineTo(1790,805);g.moveTo(110,905);g.lineTo(1790,905);g.moveTo(1510,632);g.lineTo(1510,805);g.stroke();
 g.fillStyle='#eef1f3';g.textAlign='left';g.font='900 42px Arial';g.fillText('BK',1530,698);g.fillRect(1612,656,42,42);g.fillText('DE',1672,698);g.fillRect(1752,656,42,42);g.fillText('TAN',1530,780);g.fillRect(1650,738,42,42);g.fillRect(1712,738,84,42);g.textAlign='center';sq(g,'MADE IN CHINA',930,872,.18,'900 46px Arial')});
const plate=(s)=>mk(900,180,(g,w,h)=>{g.fillStyle='#08080a';g.fillRect(0,0,w,h);g.fillStyle='#f2f2f2';g.textAlign='center';g.textBaseline='middle';g.font='500 '+(s[0]==='M'?104:88)+'px '+KF;g.fillText(s,w/2,h/2+4)}),tP1=plate('Tactical Master Pro'),tP2=plate('Made by 기헌');
const KN=['BACK','UP','DOWN','ENTER'],tK=KN.map((n,i)=>mk(360,360,(g,w)=>{g.fillStyle='#f6f6f4';g.fillRect(0,0,w,w);g.strokeStyle=g.fillStyle='#26282c';g.lineWidth=5;g.strokeRect(14,14,w-28,w-28);g.textAlign='center';g.font='600 62px "Segoe UI",Arial';g.fillText(n,w/2,322);g.lineWidth=34;g.beginPath();
 if(i===1||i===2){const s=i===1?1:-1,y=150;g.moveTo(180,y+95*s);g.lineTo(180,y-20*s);g.stroke();g.beginPath();g.moveTo(180,y-105*s);g.lineTo(240,y-10*s);g.lineTo(120,y-10*s);g.fill()}
 else if(i===0){g.moveTo(120,105);g.lineTo(215,105);g.arc(215,165,60,-Math.PI/2,Math.PI/2);g.lineTo(150,225);g.stroke();g.beginPath();g.moveTo(58,105);g.lineTo(140,42);g.lineTo(140,168);g.fill()}
 else{g.moveTo(265,50);g.lineTo(265,175);g.lineTo(150,175);g.stroke();g.beginPath();g.moveTo(72,175);g.lineTo(155,112);g.lineTo(155,238);g.fill()}}));
const tRk=mk(300,420,(g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle='#ffe9e6';g.textAlign='center';g.font='600 76px Arial';g.fillText('ON',w/2,130);g.fillText('OFF',w/2,345)});
const SEGS=['1110111','0010010','1011101','1011011','0111010','1101011','1101111','1010010','1111111','1111011'];
const tV=mk(928,420,(g,w,h)=>{g.fillStyle='#0c0c0d';g.fillRect(0,0,w,h);const on=S.on,s=S.volts.toFixed(2).replace('.','');for(let i=0;i<3;i++){g.save();g.translate(90+i*265,62);g.transform(1,0,-.07,1,18,0);const m=SEGS[+s[i]],W=170,H=290,t=34,d=[[t*.6,0,W-t*1.2,t],[0,t*.6,t,H/2-t*.9],[W-t,t*.6,t,H/2-t*.9],[t*.6,H/2-t/2,W-t*1.2,t],[0,H/2+t*.3,t,H/2-t*.9],[W-t,H/2+t*.3,t,H/2-t*.9],[t*.6,H-t,W-t*1.2,t]];
 d.forEach((r,k)=>{const l=on&&m[k]==='1';g.fillStyle=l?'#ff2a22':on?'#3a3536':'#a9abab';g.beginPath();g.roundRect(...r,9);g.fill()});g.fillStyle=on&&i===0?'#ff2a22':on?'#3a3536':'#a9abab';g.beginPath();g.arc(W+30,H-16,19,0,7);g.fill();g.restore()}});
const tL=mk(1170,390,(g,w,h,c)=>S.draw(c));
// ---- 부품별 재질 ----
const proj=(t,o,u,v,n,type=3)=>({type,t,to:o,tu:u,tv:v,tn:n}),B=M.bodies.map(b=>({...b})),by=Object.fromEntries(B.map(b=>[b.n,b]));
for(const b of B){const n=b.n;b.g=n.startsWith('L_')?'lid':n.startsWith('TL')?'tl':n.startsWith('TR')?'tr':n.startsWith('RK')?'rk':n.startsWith('SL')?'sl':/^K\d/.test(n)?'k'+n[1]:'base';b.type=0;b.mat=[.5,.04,0,0];
 if(/shell$|block|panel|plate$|ctrl|hinge|pin/.test(n)&&n!=='B_usb_shell')b.mat=[.5,.045,0,/shell|pin/.test(n)?2.6:1.9];if(/ctrl/.test(n))b.mat=[.42,.045,0,0];if(/screw/.test(n))b.mat=[.28,.5,1,0];if(/B_slider$|usb_shell|sma$/.test(n))b.mat=[.3,.5,1,0];if(/latch/.test(n))b.mat=[.36,.045,0,0];if(/rocker/.test(n))b.mat=[.28,.05,0,0];if(/spk_ring/.test(n))b.mat=[.16,.05,0,0];if(/spk_mesh/.test(n)){b.type=2;b.mat=[.45,.05,0,0]}if(/acryl/.test(n)){b.mat=[.12,.06,0,0];b.alpha=.92}if(/foot/.test(n))b.mat=[.7,.03,0,3];if(/bezel/.test(n))b.mat=[.3,.045,0,0];if(/_cover/.test(n)){b.mat=[.08,.05,0,0];b.alpha=.26}if(/hatch/.test(n))b.mat=[.35,.05,0,0]}
const px=(n,t,x0,x1,y0,y1,f=1,type)=>{const b=by[n];Object.assign(b,f>0?proj(t,[x0,y0,0],[1/(x1-x0),0,0],[0,1/(y1-y0),0],[0,0,1],type):proj(t,[x0,y1,0],[1/(x1-x0),0,0],[0,-1/(y1-y0),0],[0,0,-1],type))};
px('L_label',tTop,-47.4,47.4,-25.4,25.4);by.L_label.mat=[.33,.05,0,0];
[-29.6,-10.55,8.5,27.55].forEach((x,i)=>{px(`K${i}_cap`,tK[i],x-5.55,x+5.55,-28.15,-17.05)});px('L_lcd',tL,-38.95,38.95,-15.45,10.45,-1,4);by.L_lcd.mat=[.06,.045,0,0];by.L_lcd.col=[.006,.006,.02];px('L_plate1',tP1,-15,15,-35,-29,-1);px('L_plate2',tP2,-13.5,13.5,22.3,28.3,-1);px('B_volt',tV,-1.9,21.3,.1,10.6,1,4);by.B_volt.mat=[.15,.045,0,0];px('RK_rocker',tRk,33.5,43.4,-1.1,12.6);
// ---- 동작 상태 ----
const LID=110*Math.PI/180,LAT=100*Math.PI/180,st={lid:0,tl:0,tr:0,rk:0,k:[0,0,0,0],t:[0,0,0,0]},go={lid:0,tl:0,tr:0,pend:null};let X={};
const pose=()=>{const e=t=>t*t*(3-2*t),L=rotX(-e(st.lid)*LID,50.3,46),lt=a=>mul(L,rotX(-e(a)*LAT,-44.7,59));X={base:I(),lid:L,tl:lt(st.tl),tr:lt(st.tr),rk:rotX(-st.rk*16*Math.PI/180,5.8,41),sl:tr(4.9+A.vol()*10.6-12,0,0)};st.k.forEach((v,i)=>X['k'+i]=tr(0,0,-2.6*v));TX.forEach((x,i)=>{X['t'+i+'b']=tr(x,TY,TG.z);X['t'+i+'v']=X['t'+i+'b'];X['t'+i+'s']=mul(X['t'+i+'b'],rotZ(S.on?-.182:0,-11,95.5));X['t'+i+'p']=mul(X['t'+i+'b'],rotX(-(1-e(st.t[i]))*TG.open*RAD,...TG.hinge))});
 const q=e(st.lid),mx=(a,b)=>a+(b-a)*q,p0=[0,38,40.5],p1=[0,38+mx(9,4),40.5+mx(2.5,11)],p3=ap(L,[0,38,54]),p2=ap(L,[0,38+mx(9,4),54-mx(5,13)]);let o=0;
 for(let w=0;w<WN;w++)for(let s=0;s<=SEG;s++){const t=s/SEG,u=1-t,b=[u*u*u,3*u*u*t,3*u*t*t,t*t*t],d=[-3*u*u,3*u*u-6*u*t,6*u*t-3*t*t,3*t*t],f=(k,i)=>k[0]*p0[i]+k[1]*p1[i]+k[2]*p2[i]+k[3]*p3[i],y=f(b,1),z=f(b,2),dy=f(d,1),dz=f(d,2),l=Math.hypot(dy,dz);
  for(let r=0;r<RD;r++){const a=r/RD*2*Math.PI,c=Math.cos(a),sn=Math.sin(a),ny=-dz/l*sn,nz=dy/l*sn;wv[o++]=-4.2+w*1.4+c*.69;wv[o++]=y+ny*.6;wv[o++]=z+nz*.6;wv[o++]=c;wv[o++]=ny;wv[o++]=nz}}gl.bindBuffer(gl.ARRAY_BUFFER,wb);gl.bufferSubData(gl.ARRAY_BUFFER,0,wv)};
const WC=['#8d8272','#c8282d','#e07a1f','#e8c52a','#1f8f7a','#2266c4','#7a5bb5'].map(h=>[1,3,5].map(i=>Math.pow(parseInt(h.substr(i,2),16)/255,2.2)));
const lid=v=>{if(v){go.tl=go.tr=1;go.pend='lid'}else{go.lid=0;go.pend='lock'}view('all')},latch=(k,v)=>{if(st.lid>0||go.lid||go.pend)return msg('덮개가 열려 있을 때는 걸쇠를 잠글 수 없습니다');for(const i of k)go[i]=v;dirty=1};
// ---- 카메라 ----
const RAD=Math.PI/180,VW={all:['전체',-84,29,1290,[0,205,62]],home:['콘트롤러',-62,34,470,[0,8,40]],use:['사용 시점',-90,50,500,[0,26,62]]};
// 패널이 차지하는 오른쪽(가로 화면) 또는 아래쪽(세로 화면) 비율. 그만큼 그림을 옆이나 위로 민다
const cover=()=>{const p=$('#panel'),v=matchMedia('(orientation:portrait)').matches;return v?[0,(p.offsetHeight+8)/H()]:[(p.offsetWidth+12)/Wd(),0]},fit=()=>{const[x,y]=cover(),a=Wd()/H();return Math.max(.86,1.02/(a*(1-x)),.8/(1-y))};
const cam={a:-62*RAD,e:34*RAD,d:470,t:[0,8,40]};let fly=null,dirty=1;const H=()=>cv.clientHeight||1,Wd=()=>cv.clientWidth||1;
const view=k=>{const v=VW[k],f=fit();let da=(v[1]*RAD-cam.a)%(2*Math.PI);if(da>Math.PI)da-=2*Math.PI;if(da<-Math.PI)da+=2*Math.PI;fly={t:0,s:{...cam,t:[...cam.t]},da,e:v[2]*RAD,d:v[3]*f,p:v[4]};dirty=1};

let VP=I(),eye=[0,0,0];const camera=()=>{const c=Math.cos(cam.e);eye=[cam.t[0]+cam.d*c*Math.cos(cam.a),cam.t[1]+cam.d*c*Math.sin(cam.a),cam.t[2]+cam.d*Math.sin(cam.e)];const pr=persp(30*RAD,Wd()/H(),10,5000);const[sx,sy]=cover();pr[8]=sx;pr[9]=-sy*.9;const s=Math.sin(cam.e);VP=mul(pr,look(eye,cam.t,[-s*Math.cos(cam.a),-s*Math.sin(cam.a),c]))};
// ---- 그리기 ----
// 배경 그림을 절반 크기로 한 번 그려 3번 자리에 둔다
const bfb=gl.createFramebuffer();let bt=null;const bake=(w,h)=>{if(bt)gl.deleteTexture(bt);bt=gl.createTexture();const a=Math.max(1,w>>1),b=Math.max(1,h>>1);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,bt);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,a,b);for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 gl.bindFramebuffer(gl.FRAMEBUFFER,bfb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,bt,0);gl.viewport(0,0,a,b);gl.disable(gl.DEPTH_TEST);gl.useProgram(PB.p);gl.uniform2f(PB.u.scr,a,b);gl.bindVertexArray(bvao);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindFramebuffer(gl.FRAMEBUFFER,null)};
const LD=nrm([-.42,-.48,.95]),LM=mul(ortho(190,50,650),look([LD[0]*350,LD[1]*350+20,LD[2]*350+40],[0,20,40],[0,1,0])),LM2=mul(ortho(400,100,1500),look([LD[0]*800,LD[1]*800+TY,LD[2]*800+60],[0,TY,60],[0,1,0]));
let sg1='',sg2='';   // 그림자 지도는 그림자를 만드는 것이 움직였을 때만 다시 그린다. LT 에서는 키와 볼륨의 그림자 변화를 무시한다
const draw=()=>{const dpr=ratio(),w=Math.max(1,Math.round(Wd()*dpr)),h=Math.max(1,Math.round(H()*dpr));if(cv.width!==w||cv.height!==h||!bt){cv.width=w;cv.height=h;bake(w,h)}camera();pose();for(const t of todo)t.put();todo.clear();   // 글자와 화면 그림은 그릴 때 한 번만 올린다
 const a1=[st.lid,st.tl,st.tr]+(LT?'':'/'+st.k+'/'+st.rk+'/'+A.vol()),a2=''+st.t+(S.on?1:0);gl.enable(gl.DEPTH_TEST);gl.viewport(0,0,SZ,SZ);
 if(!WK&&a1!==sg1){sg1=a1;gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(PS.p);gl.uniformMatrix4fv(PS.u.L,false,LM);gl.uniform1f(PS.u.Q,Q*32767/32767);gl.bindVertexArray(vao);for(const b of B){gl.uniformMatrix4fv(PS.u.G,false,X[b.g]);gl.drawElements(gl.TRIANGLES,b.c,gl.UNSIGNED_INT,b.i*4)}gl.uniform1f(PS.u.Q,1);gl.uniformMatrix4fv(PS.u.G,false,I());gl.bindVertexArray(wvao);gl.drawElements(gl.TRIANGLES,wi.length,gl.UNSIGNED_SHORT,0)}
 if(!WK&&a2!==sg2){sg2=a2;gl.useProgram(PS.p);gl.bindFramebuffer(gl.FRAMEBUFFER,fb2);gl.clear(gl.DEPTH_BUFFER_BIT);gl.uniformMatrix4fv(PS.u.L,false,LM2);gl.uniform1f(PS.u.Q,TG.q);gl.bindVertexArray(tvao);TX.forEach((_,i)=>{for(const b of TG.bodies){gl.uniformMatrix4fv(PS.u.G,false,X['t'+i+b.b]);gl.drawElements(gl.TRIANGLES,b.c,gl.UNSIGNED_INT,b.i*4)}})}
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(PC.p);gl.uniform2f(PC.u.scr,w,h);gl.uniform1i(PC.u.tex,3);gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(bvao);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);const u=P.u;gl.useProgram(P.p);gl.uniform2f(u.scr,w,h);gl.uniformMatrix4fv(u.VP,false,VP);gl.uniformMatrix4fv(u.L,false,LM);gl.uniform3fv(u.eye,eye);gl.uniform3fv(u.LD,LD);gl.uniform1i(u.tex,0);gl.uniform1i(u.sh,1);gl.uniform1i(u.sh2,2);gl.uniform1i(u.bgt,3);gl.uniformMatrix4fv(u.L2,false,LM2);gl.uniform1f(u.wide,1);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,sm2);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,sm);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tTop.t);
 const set=(G,q,type,col,mat,al)=>{gl.uniformMatrix4fv(u.G,false,G);gl.uniform1f(u.Q,q);gl.uniform1f(u.type,type);gl.uniform3fv(u.col,col);gl.uniform4fv(u.mat,mat);gl.uniform1f(u.alpha,al)};
 if(eye[2]>1){set(I(),1,5,[1,1,1],[1,0,0,0],1);gl.bindVertexArray(gvao);gl.drawArrays(gl.TRIANGLE_FAN,0,4)}
 gl.bindVertexArray(tvao);TX.forEach((_,i)=>{for(const b of TG.bodies){set(X['t'+i+b.b],TG.q,b.ty,b.b==='v'?S.on?[4,.12,.06]:[.05,.02,.02]:b.col,b.mat,1);gl.drawElements(gl.TRIANGLES,b.c,gl.UNSIGNED_INT,b.i*4)}});gl.uniform1f(u.wide,0);
 gl.bindVertexArray(wvao);for(let i=0;i<WN;i++){set(I(),1,0,WC[i],[.4,.045,0,0],1);gl.drawElements(gl.TRIANGLES,SEG*RD*6,gl.UNSIGNED_SHORT,i*SEG*RD*12)}
 gl.bindVertexArray(vao);const one=b=>{set(X[b.g],Q,b.type,b.col,b.mat,b.alpha||1);if(b.t){gl.bindTexture(gl.TEXTURE_2D,b.t.t);gl.uniform3fv(u.to,b.to);gl.uniform3fv(u.tu,b.tu);gl.uniform3fv(u.tv,b.tv);gl.uniform3fv(u.tn,b.tn);gl.uniform1f(u.emi,S.on?b.n==='B_volt'?1.5:.95:b.n==='B_volt'?.18:.25)}gl.drawElements(gl.TRIANGLES,b.c,gl.UNSIGNED_INT,b.i*4)};
 for(const b of B)if(!b.alpha)one(b);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.enable(gl.CULL_FACE);for(const b of B)if(b.alpha)one(b);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);gl.bindVertexArray(null);if(!fen)sent()};
// ---- 집기 ----
const inv=m=>{const r=I();for(let i=0;i<3;i++)for(let j=0;j<3;j++)r[j*4+i]=m[i*4+j];for(let i=0;i<3;i++)r[12+i]=-(r[i]*m[12]+r[4+i]*m[13]+r[8+i]*m[14]);return r};
const ray=(x,y)=>{const f=nrm(sub(cam.t,eye)),s=Math.sin(cam.e),c=Math.cos(cam.e),up=[-s*Math.cos(cam.a),-s*Math.sin(cam.a),c],r=cross(f,up),k=Math.tan(15*RAD),[sx,sy]=cover(),ph=sy*.9,nx=(x/Wd()*2-1+sx)*k*Wd()/H(),ny=(1-y/H()*2-ph)*k;return nrm(f.map((v,i)=>v+r[i]*nx+up[i]*ny))};
const pick=(x,y)=>{pose();const D=ray(x,y);let best=1e9,hit=null;const all=B.map(b=>[b,pos,idx,Q]);TX.forEach((_,i)=>{for(const b of TG.bodies)all.push([{...b,g:'t'+i+b.b,n:'target'},TP,TI,TG.q])});for(const[b,pos,idx,Q]of all){const m=inv(X[b.g]),o=ap(m,eye),d=sub(ap(m,ap(tr(...eye),D)),o);let t0=0,t1=best;for(let i=0;i<3;i++){let a=(b.lo[i]-.1-o[i])/d[i],c=(b.hi[i]+.1-o[i])/d[i];if(a>c)[a,c]=[c,a];t0=Math.max(t0,a);t1=Math.min(t1,c)}if(t0>t1)continue;
 for(let i=b.i;i<b.i+b.c;i+=3){const A=idx[i]*3,Bq=idx[i+1]*3,C=idx[i+2]*3,ax=pos[A]*Q,ay=pos[A+1]*Q,az=pos[A+2]*Q,e1=[pos[Bq]*Q-ax,pos[Bq+1]*Q-ay,pos[Bq+2]*Q-az],e2=[pos[C]*Q-ax,pos[C+1]*Q-ay,pos[C+2]*Q-az],p=cross(d,e2),det=dot(e1,p);if(Math.abs(det)<1e-9)continue;const tv=[o[0]-ax,o[1]-ay,o[2]-az],U=dot(tv,p)/det;if(U<0||U>1)continue;const q=cross(tv,e1),Vv=dot(d,q)/det;if(Vv<0||U+Vv>1)continue;const t=dot(e2,q)/det;if(t>0&&t<best){best=t;hit=b}}}return hit&&{b:hit,p:eye.map((v,i)=>v+D[i]*best)}};
const act=b=>b.g==='rk'||b.g==='sl'||/slider/.test(b.n)||b.g[0]==='k'||b.g==='tl'||b.g==='tr'||b.g==='lid'||b.n==='target'&&!!S.t[b.g[1]];
const pts=new Map;let dn=null,mv=0;const volAt=(x,y)=>{const D=ray(x,y),t=(46-eye[2])/D[2];setVol((eye[0]+D[0]*t-4.9)/10.6)};
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);fly=null;audio();if(pts.size===1){mv=0;const h=pick(e.clientX,e.clientY);dn={h,btn:e.button,mode:'orbit'};if(h&&e.button===0){if(h.b.g[0]==='k'){dn.mode='key';dn.k=+h.b.g[1];kd(dn.k)}else if(h.b.g==='sl'||/slider/.test(h.b.n)){dn.mode='vol';volAt(e.clientX,e.clientY)}}}else if(dn){if(dn.mode==='key')ku(dn.k);dn.mode='pinch'}});
const pan=(x,y)=>{const s=cam.d*2*Math.tan(15*RAD)/H(),a=cam.a,se=Math.sin(cam.e),ce=Math.cos(cam.e),r=[-Math.sin(a),Math.cos(a),0],u=[-se*Math.cos(a),-se*Math.sin(a),ce];cam.t=cam.t.map((v,i)=>v-(r[i]*x-u[i]*y)*s)};
cv.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p){if(e.pointerType==='mouse'&&!fly){const n=performance.now();if(n-(cv._t||0)>60){cv._t=n;const h=pick(e.clientX,e.clientY);cv.classList.toggle('hit',!!(h&&act(h.b)))}}return}const dx=e.clientX-p[0],dy=e.clientY-p[1];
 if(pts.size===2){const o=[...pts.entries()].find(v=>v[0]!==e.pointerId)[1],a=Math.hypot(p[0]-o[0],p[1]-o[1]),b=Math.hypot(e.clientX-o[0],e.clientY-o[1]);if(b>5)cam.d=Math.min(2200,Math.max(90,cam.d*a/b));pan(dx/2,dy/2)}
 else if(dn&&dn.mode==='vol')volAt(e.clientX,e.clientY);else if(dn&&dn.mode==='orbit'){mv+=Math.abs(dx)+Math.abs(dy);if(dn.btn===2||e.shiftKey)pan(dx,dy);else{cam.a-=dx*.0065;cam.e=Math.max(-89*RAD,Math.min(89*RAD,cam.e+dy*.0065))}}p[0]=e.clientX;p[1]=e.clientY;dirty=1});
const end=e=>{if(!pts.delete(e.pointerId)||pts.size||!dn)return;const d=dn;dn=null;if(d.mode==='key')return ku(d.k);if(e.type==='pointercancel'||d.mode!=='orbit'||mv>6||d.btn)return;if(!d.h)return A.blank();const g=d.h.b.g;if(g==='rk')sw(!S.on);else if(g==='tl'||g==='tr')st.lid>0?0:latch([g],go[g]?0:1);else if(g==='lid')lid(!go.lid);else if(d.h.b.n==='target')shot(+g[1])};
cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);cv.addEventListener('contextmenu',e=>e.preventDefault());cv.addEventListener('wheel',e=>{e.preventDefault();fly=null;cam.d=Math.min(2200,Math.max(90,cam.d*Math.exp(e.deltaY*.0011)));dirty=1},{passive:false});
// ---- 움직임 ----
let last=0;const step=(o,k,g,r)=>{if(o[k]===g)return false;o[k]=g>o[k]?Math.min(g,o[k]+r):Math.max(g,o[k]-r);return true};
const frame=n=>{if(LT&&n-last<(WK?48:30)||!gate())return;const dt=Math.min(.25,(n-last)/1000);last=n;let m=false;
 if(go.pend==='lid'&&st.tl===1&&st.tr===1){go.lid=1;go.pend=null;}if(go.pend==='lock'&&st.lid===0){go.tl=go.tr=0;go.pend=null}if(st.lid===1&&go.lid)A.opened();
 m=step(st,'lid',go.lid,dt/1.1)||m;m=step(st,'tl',go.tl,dt/.35)||m;m=step(st,'tr',go.tr,dt/.35)||m;m=step(st,'rk',S.on?1:0,dt/.08)||m;st.k.forEach((v,i)=>{m=step(st.k,i,held[i],dt/.06)||m});st.t.forEach((v,i)=>{m=step(st.t,i,S.t[i]?1:0,dt/(S.t[i]?.4:.25))||m});
 if(fly){fly.t=Math.min(1,fly.t+dt/.6);const q=fly.t*fly.t*(3-2*fly.t),s=fly.s;cam.a=s.a+fly.da*q;cam.e=s.e+(fly.e-s.e)*q;cam.d=s.d+(fly.d-s.d)*q;cam.t=s.t.map((v,i)=>v+(fly.p[i]-v)*q);if(fly.t===1)fly=null;m=true}
 if(m||dirty){dirty=0;draw()}};
const dbg={LT,get qy(){return qy},cam,st,go,view,lid,latch,setVol,pick,draw:()=>draw(),project:p=>{const v=[0,1,2,3].map(i=>VP[i]*p[0]+VP[4+i]*p[1]+VP[8+i]*p[2]+VP[12+i]);return[(v[0]/v[3]+1)/2*Wd(),(1-v[1]/v[3])/2*H()]},get X(){return X}};
{const v=VW.all,f=fit();Object.assign(cam,{a:v[1]*RAD,e:v[2]*RAD,d:v[3]*f,t:[...v[4]]})}
if(S.on){st.lid=st.tl=st.tr=st.rk=go.lid=go.tl=go.tr=1;st.t=S.t.map(v=>v?1:0)} // 켜진 채로 3D를 다시 켜면 덮개가 열린 모습부터
tV.up();tL.up();
return{frame,lid,opened:()=>st.lid===1&&!!go.lid,touch:()=>{dirty=1},power:()=>{tV.up();dirty=1},screen:()=>{tL.up();dirty=1},dbg,
 dispose:()=>{dead=true;const x=gl.getExtension('WEBGL_lose_context');if(x)x.loseContext();cv.width=cv.height=1}};
};

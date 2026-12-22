// すべてのシェーダー。3D 用の行列・頂点・カメラは一切使わず、画面の 2D 座標だけで絵を作る。
const H = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
export const FULL = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n=h21(p); return vec2(n,h21(p+n+17.3)); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

// ------------------------------------------------------------------ G バッファ
export const BODY_VS = `#version 300 es
layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec4 a2; layout(location=3) in vec4 a3;
layout(location=4) in vec4 v0; layout(location=5) in vec4 v1; layout(location=6) in vec4 v2; layout(location=7) in vec4 v3; layout(location=8) in vec4 a8;
uniform vec4 view; uniform float px;
out vec2 lp; flat out vec4 f0,f1,f2,f3,f8; flat out vec2 V[8];
void main(){
  vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  lp=q*(a1.xy+px*2.);
  vec2 w=a0.xy+vec2(a0.z*lp.x-a0.w*lp.y,a0.w*lp.x+a0.z*lp.y);
  gl_Position=vec4((w-view.xy)/view.zw,0.,1.);
  f0=a0;f1=a1;f2=a2;f3=a3;f8=a8;
  V[0]=v0.xy;V[1]=v0.zw;V[2]=v1.xy;V[3]=v1.zw;V[4]=v2.xy;V[5]=v2.zw;V[6]=v3.xy;V[7]=v3.zw;
}`;

const SDF = `
in vec2 lp; flat in vec4 f0,f1,f2,f3,f8; flat in vec2 V[8];
uniform float px;
float sdBox(vec2 p,vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
float sdSeg(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,e=b-a; return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.)); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float shape(vec2 p){
  vec2 b=f1.xy; int k=int(f1.z+.5); float r=f1.w;
  if(k==0) return sdBox(p,b-r)-r;
  if(k==1) return length(p)-b.x;
  if(k==2){ // 任意の凸多角形
    int n=int(f3.w+.5); float d=1e9,s=-1e9;
    for(int i=0;i<n;i++){ vec2 a=V[i],c=V[(i+1)%n]; d=min(d,sdSeg(p,a,c)); vec2 e=c-a; s=max(s,dot(p-a,vec2(e.y,-e.x))/length(e)); }
    return s<0.?-d:d;
  }
  if(k==3){ // ボウリングのピン：高さに応じて半径が変わる回転体の輪郭
    float y=p.y/b.y; float w=.98*sqrt(max(0.,1.-pow(abs((y+.42)/.62),2.6)));
    float head=length((p-vec2(0.,b.y*.70))/vec2(1.))-b.y*.285;
    float body=(abs(p.x)-b.x*w*.98)*.72; body=max(body,-(p.y+b.y)); body=max(body,p.y-b.y*.2);
    float neck=max(abs(p.x)-b.x*.40,abs(p.y-b.y*.32)-b.y*.34);
    return smin(smin(body,neck,b.y*.16),head,b.y*.12);
  }
  if(k==4){ // ボトル
    float body=sdBox(p+vec2(0.,b.y*.22),vec2(b.x,b.y*.78)-b.x*.35)-b.x*.35;
    float neck=sdBox(p-vec2(0.,b.y*.7),vec2(b.x*.34,b.y*.3));
    return smin(body,neck,b.x*.5);
  }
  if(k==5){ // 歯車：f3.w = 歯数
    float a=atan(p.y,p.x),l=length(p),n=f3.w; float t=smoothstep(-.35,.35,cos(a*n));
    float d=l-mix(b.x*.84,b.x,t); float ho=abs(l-b.x*.46)-b.x*.17; float sp=(abs(sin(a*2.5))-.24)*l*.8; 
    return max(d*.9,-max(ho,-sp));
  }
  // アヒル
  float s=b.x; vec2 q=p/s;
  float bd=(length((q+vec2(-.05,.22))/vec2(.88,.5))-1.)*.5; float hd=length(q-vec2(.42,.45))-.36; float tl=sdSeg(q,vec2(-.6,-.05),vec2(-.9,.22))-.12;
  float bk=sdSeg(q,vec2(.75,.4),vec2(.95,.38))-.08;
  return min(smin(smin(bd,hd,.25),tl,.25),bk)*s;
}`;

export const BODY_FS = H + SDF + NOISE + `
layout(location=0) out vec4 g0; layout(location=1) out vec4 g1; layout(location=2) out vec4 g2;
void main(){
  float d=shape(lp); float cov=clamp(.5-d/px,0.,1.); if(cov<=0.) discard;
  int k=int(f1.z+.5), mat=int(f2.w+.5); vec2 b=f1.xy; float seed=f3.y, mn=min(b.x,b.y);
  float e=px*.75; vec2 gr=vec2(shape(lp+vec2(e,0))-shape(lp-vec2(e,0)),shape(lp+vec2(0,e))-shape(lp-vec2(0,e)))/(2.*e); float gl=length(gr); if(gl>1.)gr/=gl;
  float bw=clamp(mn*.34,px*1.5,.09); float t=clamp(1.+d/bw,0.,1.);
  vec3 n=vec3(gr*t*t*.85,1.);
  if(k==1) n=vec3(lp/b.x*.98,sqrt(max(.03,1.-dot(lp,lp)/(b.x*b.x))));
  if(k==3||k==4||mat==15){ float u=clamp(lp.x/b.x*(k==3?1.15:1.),-.96,.96); n=vec3(u,gr.y*t*.6,sqrt(1.-u*u)); }
  if(k==6){ float q=clamp(1.+d/(b.x*.45),0.,1.); n=vec3(gr*q,.55); }
  vec3 c=f2.rgb; float gloss=.25,metal=0.,em=f3.x,alpha=1.; vec2 sp=lp+seed*37.;
  vec2 lo=b.x>b.y?lp:lp.yx; float hl=max(b.x,b.y),hs=mn;
  if(mat==1){ float s=fbm(sp*3.),s2=vn(sp*28.); c*=.74+.38*s+.12*s2; c*=mix(1.,.82,smoothstep(.55,.75,fbm(sp*vec2(9.,1.3)))); n.xy+=(vec2(vn(sp*22.),vn(sp*22.+9.))-.5)*.28; gloss=.1; c=mix(c,c*1.28,t*t*.5); }
  else if(mat==2){ float g=fbm(vec2(lo.x*1.6,lo.y*26.)+seed*31.); float ring=sin((lo.y*30.+fbm(lo*vec2(1.2,5.)+seed*9.)*7.)); c*=.72+.42*g+.07*ring; c=mix(c,c*.62,smoothstep(hl-.02,hl,abs(lo.x))*.6); n.xy+=(g-.5)*vec2(.1,.16); gloss=.3; }
  else if(mat==3){ float g=vn(vec2(lo.x*3.,lo.y*160.)+seed*7.); c*=.82+.3*g; metal=1.; gloss=.62; }
  else if(mat==4){ alpha=.34+.5*t*t; gloss=1.; c*=1.+.4*smoothstep(.02,.0,abs(fract((lp.x+lp.y)*1.3+seed)-.5)-.08); metal=.35; }
  else if(mat==5){ gloss=.85; float s=smoothstep(px,-px,abs(abs(lo.x)-hl*.62)-hl*.025); c=mix(c,c*.35+.55,s*.75); c*=.92+.16*(lp.y/b.y*.5+.5); }
  else if(mat==6){ float s=fbm(sp*2.6); c*=.62+.7*s; vec2 q=(vec2(fbm(sp*3.3),fbm(sp*3.3+31.))-.5); n.xy+=q*1.5; c=mix(c,c*1.35,t*t*.55); gloss=.12; }
  else if(mat==7){ float s=fbm(sp*7.); c*=.7+.55*s; c=mix(c,vec3(.72,.66,.58)*.8,smoothstep(-.022,-.006,d)*.55); n.xy+=(vec2(vn(sp*30.),vn(sp*30.+5.))-.5)*.3; gloss=.08; }
  else if(mat==8){ vec2 q=lp/b; float band=step(abs(q.y-.1),.36); vec3 c2=.5+.45*cos(6.283*(seed*3.+vec3(0.,.33,.67))); c=mix(c,mix(c2,vec3(.95,.92,.84),.35),band*.85);
    float ic=length((lp-vec2(0.,b.y*.1))/mn)-.34; c=mix(c,f2.rgb*.8,smoothstep(.04,-.04,ic)); float tx=step(.4,h21(vec2(floor(q.x*9.),floor(q.y*12.)+seed*50.)))*step(-.88,q.y)*step(q.y,-.42)*step(abs(q.x),.75); c=mix(c,vec3(.98),tx*.45); gloss=.4; }
  else if(mat==9){ float s=fbm(lp/b.x*2.2+seed*13.+fbm(lp/b.x*3.)*1.6); c=mix(c*.55,c*1.35+.05,s); gloss=1.; 
    vec2 q=lp/b.x-vec2(.25,.35); float ho=min(min(length(q),length(q-vec2(.2,.02))),length(q-vec2(.08,-.2))); c=mix(c,vec3(.02),smoothstep(.075,.05,ho)*step(.3,b.x)); }
  else if(mat==10){ c=vec3(.95,.93,.88); float y=lp.y/b.y; float s=step(abs(y-.36),.03)+step(abs(y-.46),.022); c=mix(c,vec3(.78,.06,.07),clamp(s,0.,1.)); gloss=.9; }
  else if(mat==11||mat==12){ float dep=-d; int nv=int(f3.w+.5); if(k==0||nv==4){ vec2 A=k==0?vec2(1,b.y):V[2],B=k==0?vec2(-1,b.y):V[3]; vec2 e2=normalize(B-A); vec2 tn=vec2(e2.y,-e2.x); dep=dot(A-lp,tn); gr=vec2(tn); n=vec3(tn*(1.-smoothstep(0.,.07,dep))*.7,1.); gr=vec2(f0.z*tn.x-f0.w*tn.y,f0.w*tn.x+f0.z*tn.y); } vec2 w=vec2(f0.z*lp.x-f0.w*lp.y,f0.w*lp.x+f0.z*lp.y)+f0.xy; float s=fbm(w*1.1),s2=vn(w*19.); c*=.62+.62*s+.18*s2; c*=mix(1.,.5,smoothstep(0.,3.,dep));
    n.xy+=(vec2(vn(w*14.),vn(w*14.+3.))-.5)*.32; float top=smoothstep(.55,.9,gr.y);
    if(mat==12){ float edge=.16+.12*vn(w*3.); float m=smoothstep(edge,edge-.05,dep)*top; c=mix(c,mod(f8.w,2.)>.5?vec3(.86,.92,1.):vec3(.23,.36,.12)*(.7+.6*s2),m); } else c=mix(c,c*1.5+.02,smoothstep(.07,.0,dep)*top); gloss=.12; }
  else if(mat==13){ float y=lp.y/b.x; float s=smoothstep(.02,-.02,abs(abs(y)-.32)-.07); c=mix(c*(.7+.5*vn(sp*9.)),vec3(1.,.62,.16),s); metal=1.-s; gloss=.75; }
  else if(mat==14){ c*=.85+.25*vn(sp*vec2(3.,60.)); metal=1.; gloss=.85; }
  else if(mat==15){ float y=lp.y/b.y; vec3 c2=.5+.45*cos(6.283*(seed*5.+vec3(.1,.4,.75))); c=mix(c,c2,step(abs(y),.2)*.8); float cap=step(.86,abs(y)); c=mix(c,vec3(.75),cap); metal=cap*.8+.2; gloss=.8; }
  else if(mat==16){ float y=lp.y/b.y; float la=step(abs(y+.25),.3); vec3 c2=.5+.45*cos(6.283*(seed*7.+vec3(0.,.3,.6))); c=mix(c,mix(vec3(.96),c2,step(abs(y+.25),.16)),la); c=mix(c,vec3(.85,.15,.12),step(.8,y)); gloss=.95; }
  else if(mat==17){ c=f2.rgb; gloss=.5; }
  else if(mat==18){ vec2 q=fract(lp/vec2(.42,.6)+.5)-.5; float win=step(abs(q.x),.3)*step(abs(q.y),.34); c*=.8+.3*fbm(sp*5.); c=mix(c,vec3(.12,.17,.22),win); gloss=mix(.1,.9,win); }
  else if(mat==19){ vec2 q=lp/b.x; c=mix(c,vec3(1.,.42,.05),smoothstep(.72,.76,q.x)*step(.2,q.y)); float ey=length(q-vec2(.52,.52)); c=mix(c,vec3(.02),smoothstep(.07,.05,ey)); c=mix(c,vec3(1.),smoothstep(.03,.015,length(q-vec2(.54,.545)))); float wi=abs(length((q+vec2(.12,.16))/vec2(.45,.26))-1.); c*=mix(.8,1.,smoothstep(.0,.09,wi)); gloss=.8; }
  else { c*=.95+.1*vn(sp*8.); gloss=.5; }
  n=normalize(n); n.xy=vec2(f0.z*n.x-f0.w*n.y,f0.w*n.x+f0.z*n.y);
  float a=cov*alpha;
  g0=vec4(c,1.)*a; g1=vec4(n.xy*.5+.5,f3.z,1.)*a; g2=vec4(em,gloss,metal,1.)*a;
}`;

/** 流体シミュレーション用：剛体の速度と占有率だけを低解像度で書く */
export const OBST_FS = H + SDF + `
out vec4 o; void main(){ float d=shape(lp); if(d>px*.6||f8.w>3.5) discard; // flag: 1=雪, 2=静的, 4=背景の飾り（流体に影響しない）
  vec2 r=vec2(f0.z*lp.x-f0.w*lp.y,f0.w*lp.x+f0.z*lp.y); o=vec4(f8.x-f8.z*r.y,f8.y+f8.z*r.x,f8.w>1.5?1.:0.,f3.z>.05?1.:0.); }`;

export const CLOTH_VS = `#version 300 es
layout(location=0) in vec2 p; layout(location=1) in vec3 n; layout(location=2) in vec2 t; layout(location=3) in vec4 c; layout(location=4) in vec4 c2;
uniform vec4 view; out vec3 N; out vec2 T; flat out vec4 C,C2; void main(){ N=n;T=t;C=c;C2=c2; gl_Position=vec4((p-view.xy)/view.zw,0.,1.); }`;
export const CLOTH_FS = H + NOISE + `
in vec3 N; in vec2 T; flat in vec4 C,C2; layout(location=0) out vec4 g0; layout(location=1) out vec4 g1; layout(location=2) out vec4 g2;
void main(){ vec3 c=C.rgb; int s=int(C.w+.5); vec2 q=T;
  if(s==1) c=mix(C.rgb,C2.rgb,step(.5,fract(q.x*5.)));
  else if(s==2) c=mix(C.rgb,C2.rgb,smoothstep(.005,-.005,length((q-.5)*vec2(C2.w,1.))-.3));
  else if(s==3){ vec2 g=abs(fract(q*vec2(6.*C2.w,6.))-.5); c=mix(C.rgb,C2.rgb,.45*step(.25,g.x)+.45*step(.25,g.y)); }
  else if(s==4){ vec2 g=fract(q*vec2(5.*C2.w,5.)+vec2(floor(q.y*5.)*.5,0.))-.5; c=mix(C.rgb,C2.rgb,smoothstep(.24,.2,length(g))); }
  else if(s==5){ float w=sin(q.x*26.)*.03; c=mix(C.rgb,C2.rgb,step(.5,fract((q.y+w)*6.))); }
  float hem=step(q.x,.02)+step(.98,q.x)+step(.975,q.y); c*=1.-.18*clamp(hem,0.,1.);
  c*=.93+.1*vn(T*vec2(160.,160.)); vec3 n=normalize(N);
  g0=vec4(c,1.); g1=vec4(n.xy*.5+.5,.35,1.); g2=vec4(0.,.12,0.,1.); }`;

// ------------------------------------------------------------------ SDF（ジャンプフラッディング）
export const SEED_FS = H + `
uniform sampler2D g0,g1; out vec2 o; void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 a=texelFetch(g0,p*2,0); vec4 b=texelFetch(g1,p*2,0); o=(a.a>.6&&b.b>.05)?gl_FragCoord.xy:vec2(-9999.); }`;
export const JFA_FS = H + `
uniform sampler2D t; uniform int stp; out vec2 o; void main(){ ivec2 p=ivec2(gl_FragCoord.xy),s=textureSize(t,0); float bd=1e12; o=vec2(-9999.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=p+ivec2(x,y)*stp; if(q.x<0||q.y<0||q.x>=s.x||q.y>=s.y)continue; vec2 c=texelFetch(t,q,0).xy; if(c.x<-9000.)continue; vec2 e=c-gl_FragCoord.xy; float d=dot(e,e); if(d<bd){bd=d;o=c;} } }`;
export const DIST_FS = H + `
uniform sampler2D t; uniform float mpp; out vec4 o; void main(){ vec2 c=texelFetch(t,ivec2(gl_FragCoord.xy),0).xy; o=vec4(c.x<-9000.?50.:length(c-gl_FragCoord.xy)*mpp,0.,0.,1.); }`;

const LIGHT = NOISE + `
uniform vec4 view; uniform sampler2D sdf,g0,g1; uniform vec3 sun,sunCol,skyCol,gndCol; 
uniform vec4 lpos[8]; uniform vec4 lcol[8]; uniform int nl; uniform float time;
vec2 w2uv(vec2 w){ return ((w-view.xy)/view.zw)*.5+.5; }
vec2 uv2w(vec2 u){ return (u*2.-1.)*view.zw+view.xy; }
float dist(vec2 w){ return texture(sdf,w2uv(w)).r; }
// 高さ付き 2D 影：光線は進むほど高くなり、障害物の高さを超えたら抜ける。
// 距離場のおかげで空の領域は一気に飛ばせ、最近接距離から半影も得られる。
float shadow25(vec2 w,float z0,vec3 L,float j){
  float lx=length(L.xy); if(lx<.05) return 1.; vec2 dir=L.xy/lx; float sl=L.z/lx; float tmax=(1.05-z0)/sl; float e=max(.02,view.z*1.7/float(textureSize(sdf,0).x)); float t=.012+e*j,s=1.;
  for(int i=0;i<44;i++){ if(t>tmax) break; vec2 q=w+dir*t; float z=z0+t*sl; float d=dist(q);
    if(d<e){ vec4 h=texture(g1,w2uv(q)); float hh=h.a>.01?h.b/h.a:0.; if(z<hh-.02) return 0.; }
    else if(z<.55) s=min(s,.2+11.*d/(t+.04));
    t+=max(d*.9,e*.8+t*.03); }
  return clamp(s,0.,1.); }
// 平面内の影（点光源・光芒用）
float shadow2(vec2 a,vec2 b,float k,float j){ vec2 e=b-a; float l=length(e); e/=l; float t=.06+.06*j,s=1.; bool out_=false;
  for(int i=0;i<22;i++){ if(t>=l) break; float d=dist(a+e*t); if(d>.03) out_=true; if(out_){ if(d<.012) return 0.; s=min(s,k*d/t); } t+=max(d*.9,.05); } return clamp(s,0.,1.); }
`;

// ------------------------------------------------------------------ ライティング
export const LIGHT_FS = H + LIGHT + `
in vec2 uv; uniform sampler2D g2,back,recv; uniform int pass; uniform float ao_; layout(location=0) out vec4 o;
vec3 env(vec3 r){ float y=r.y*.5+.5; vec3 c=mix(gndCol*.5,skyCol*1.5,smoothstep(.2,.8,y)); return c+sunCol*.6*smoothstep(.55,.95,y)*(.6+.4*sin(r.x*6.)); }
void main(){
  vec4 a=texture(g0,uv),b=texture(g1,uv),c=texture(g2,uv); float cov=a.a; vec2 w=uv2w(uv); float j=ign(gl_FragCoord.xy);
  vec3 bg=pow(texture(back,vec2(uv.x,1.-uv.y)).rgb,vec3(2.2)); float rc=texture(recv,vec2(uv.x,1.-uv.y)).r;
  float d=dist(w); vec3 res=vec3(0.); vec3 V=vec3(0.,0.,1.);
  float dbgS=1.; vec3 dbgL=vec3(0.);
  // --- 背景：影と接地遮蔽を受ける
  if(cov<.999){ float s=rc>.01?shadow25(w,0.,sun,j):1.; float ao=1.-ao_*exp(-d/.28); vec3 l=mix(vec3(1.),mix(vec3(.40,.42,.52),vec3(1.),s)*ao,rc);
    vec3 pl=vec3(0.); for(int i=0;i<nl;i++){ vec2 e=lpos[i].xy-w; float r=length(e); float f=1./(1.+r*r/(lpos[i].z*lpos[i].z)); f*=f; pl+=lcol[i].rgb*f*mix(.35,shadow2(w,lpos[i].xy,7.,j),.85)*.7; }
    res=bg*(l*.92+pl*(.25+rc)*.6); dbgS=s*ao; dbgL=l+pl; }
  // --- 物体
  if(cov>.001){ vec3 al=pow(a.rgb/cov,vec3(2.2)); vec3 n; n.xy=b.rg/cov*2.-1.; n.z=sqrt(max(.02,1.-dot(n.xy,n.xy))); n=normalize(n); float z=b.b/cov,em=c.r/cov,gl=c.g/cov,me=c.b/cov;
    float s=shadow25(w,z,sun,j); float nl_=max(dot(n,sun),0.); vec3 amb=mix(gndCol,skyCol,n.y*.5+.5);
    vec3 dif=sunCol*nl_*s*.52+amb*.8; float pw=exp2(2.+gl*7.); vec3 hv=normalize(sun+V); float spc=pow(max(dot(n,hv),0.),pw)*gl*gl*(pw*.02+.5); vec3 F=mix(vec3(.05),al,me);
    vec3 sp=sunCol*s*spc*.55*mix(vec3(.6),al,me);
    float rim=pow(1.-n.z,2.)*max(0.,dot(n.xy,normalize(sun.xy+1e-4))); sp+=sunCol*rim*.16*s;
    for(int i=0;i<nl;i++){ vec2 e=lpos[i].xy-w; float r=length(e); float f=1./(1.+r*r/(lpos[i].z*lpos[i].z)); f*=f; vec3 L=normalize(vec3(e,lpos[i].w)); float sh=mix(.3,1.,shadow2(w,lpos[i].xy,7.,j)); float q=max(dot(n,L),0.); dif+=lcol[i].rgb*f*q*sh*1.6; sp+=lcol[i].rgb*f*sh*pow(max(dot(n,normalize(L+V)),0.),pw)*gl*2.*mix(vec3(.6),al,me); }
    vec3 R=reflect(-V,n); vec3 obj=al*dif*(1.-me*.75)+sp+env(R)*F*(me*.9+gl*.25)+al*em*6.;
    res=res*(1.-cov)+obj*cov; dbgS=mix(dbgS,s,cov); dbgL=mix(dbgL,dif,cov); }
  if(pass==4) res=vec3(dbgS); if(pass==5) res=dbgL*.5;
  o=vec4(res,1.);
}`;

// ------------------------------------------------------------------ 光芒 + 煙の自己影（半解像度）
export const SHAFT_FS = H + LIGHT + `
in vec2 uv; uniform sampler2D smoke; uniform float shaft; out vec4 o;
void main(){ vec2 w=uv2w(uv); float j=ign(gl_FragCoord.xy); vec2 dir=normalize(sun.xy+vec2(0.,1e-3)); float s=0.;
  if(shaft>.001){ float d=dist(w); s=1.; float t=.1+.35*j; if(d<.02) s=.5; else for(int i=0;i<34;i++){ vec2 q=w+dir*t; vec2 u=w2uv(q); if(u.x<0.||u.y>1.||u.x>1.) break; float e=texture(sdf,u).r; if(e<.025){ s*=smoothstep(3.,16.,t)*.85; break; } s=min(s,.15+14.*e/t); t+=max(e*.85,.09); } }
  float od=0.; float st=view.w*.05; for(int i=0;i<9;i++){ vec2 q=w+dir*st*(float(i)+j); vec4 m=texture(smoke,w2uv(q)); od+=m.r+m.b*1.6; }
  o=vec4(s,exp(-od*st*.75),0.,1.); }`;

// ------------------------------------------------------------------ 水
export const DROP_VS = `#version 300 es
layout(location=0) in vec4 a; uniform vec4 view; uniform float rad; out vec2 q; flat out float f; void main(){ q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; f=a.z; gl_Position=vec4((a.xy+q*rad-view.xy)/view.zw,0.,1.); }`;
export const DROP_FS = H + `in vec2 q; flat in float f; out vec4 o; void main(){ float r=dot(q,q); if(r>1.) discard; float g=(1.-r); g=g*g*g; o=vec4(g,g*f,0.,1.); }`;
export const WATER_FS = H + LIGHT + `
in vec2 uv; uniform sampler2D src,wat; uniform vec3 wcol; uniform vec2 level; out vec4 o; uniform int pass;
void main(){ vec2 e=1./vec2(textureSize(wat,0)); vec2 m=texture(wat,uv).rg; float f=m.r; vec3 bg=texture(src,uv).rgb; 
  if(pass==8){ o=vec4(vec3(f*.05,f*.14,f*.2)+m.g*.35,1.); return; }
  float a=smoothstep(.62,.78,f); if(a<=0.){ o=vec4(bg,1.); return; }
  vec2 g=vec2(texture(wat,uv+vec2(e.x*2.,0)).r-texture(wat,uv-vec2(e.x*2.,0)).r,texture(wat,uv+vec2(0,e.y*2.)).r-texture(wat,uv-vec2(0,e.y*2.)).r);
  float edge=1.-smoothstep(.72,1.5,f); vec3 n=normalize(vec3(-g*1.6*edge-g*.12,.7)); vec2 w=uv2w(uv);
  float dep=clamp((level.x-w.y)/level.y,0.,1.);
  vec2 rip=vec2(vn(w*3.+time*.8),vn(w*3.+9.-time*.7))-.5; vec2 ru=uv+n.xy*.02*vec2(view.w/view.z,1.)+rip*.004; vec3 r=texture(src,ru).rgb;
  vec3 absb=exp(-(vec3(1.)-wcol)*mix(.8,3.4,dep)); vec3 c=r*absb+wcol*skyCol*mix(.30,.12,dep);
  float ca=pow(1.-abs(vn(w*2.2+vec2(time*.5,-time*.3))-vn(w*2.2+vec2(-time*.4,time*.35)+5.)),14.); c+=sunCol*wcol*ca*.22*(1.-dep);
  float sh=shadow25(w,.3,sun,ign(gl_FragCoord.xy)); c*=mix(.72,1.,sh);
  float up=max(0.,n.y); c+=skyCol*edge*up*.55+sunCol*.6*pow(max(dot(n,normalize(sun+vec3(0,0,1))),0.),70.)*1.5;
  float foam=clamp(m.g/max(f,.001),0.,1.); float fm=smoothstep(.22,.8,foam+(vn(w*15.)-.5)*.35); c=mix(c,(skyCol*.75+sunCol*.22)*(.75+.25*sh),fm*.8);
  o=vec4(mix(bg,c,a),1.); }`;

// ------------------------------------------------------------------ 煙・炎の合成
export const SMOKE_FS = H + LIGHT + `
in vec2 uv; uniform sampler2D smoke,half_; uniform vec3 dustCol,smokeCol; uniform float shaft; out vec4 o; uniform int pass;
vec3 fire(float t){ return vec3(2.6,.62,.07)*smoothstep(.10,.55,t)*min(t,1.)*1.5+vec3(1.5,1.05,.35)*smoothstep(.5,1.3,t)*1.1+vec3(1.,.9,.6)*smoothstep(1.2,2.4,t)*.8; }
void main(){ vec2 e=1./vec2(textureSize(smoke,0)); vec2 w=uv2w(uv); vec2 warp=(vec2(fbm(w*2.6+time*.25),fbm(w*2.6+31.-time*.2))-.5)*e*3.4; vec4 m=texture(smoke,uv+warp);
  if(pass==6){ o=vec4(m.r*.5+m.g*.8,m.b*.5+m.g*.3,m.r*.35,1.); return; }
  vec2 h=texture(half_,uv).rg; float gx=texture(smoke,uv+vec2(e.x*1.5,0)).r-texture(smoke,uv-vec2(e.x*1.5,0)).r+texture(smoke,uv+vec2(e.x*1.5,0)).b-texture(smoke,uv-vec2(e.x*1.5,0)).b;
  float gy=texture(smoke,uv+vec2(0,e.y*1.5)).r-texture(smoke,uv-vec2(0,e.y*1.5)).r+texture(smoke,uv+vec2(0,e.y*1.5)).b-texture(smoke,uv-vec2(0,e.y*1.5)).b;
  float dn=(m.r+m.b)*(.82+.36*fbm(w*3.4+time*.15)); float al=1.-exp(-dn*2.1); vec3 n=normalize(vec3(-gx,-gy,.42)); float di=.5+.5*dot(n,sun);
  vec3 alb=mix(dustCol,smokeCol,m.b/(m.r+m.b+1e-4)); vec3 l=sunCol*(.10+.62*h.g)*di*.62+mix(gndCol,skyCol,n.y*.5+.5)*.85;
  for(int i=0;i<nl;i++){ float r=length(lpos[i].xy-w); float f=1./(1.+r*r/(lpos[i].z*lpos[i].z)); l+=lcol[i].rgb*f*f*.8; }
  vec3 c=alb*l*al+fire(m.g)*(1.-.55*al); vec3 sh=sunCol*h.r*shaft*.17*(.4+.9*fbm(w*.35+vec2(time*.06,0.)));
  o=vec4(c+sh*(1.-al),al); }`;

// ------------------------------------------------------------------ 火花・雪などの点
export const SPARK_VS = `#version 300 es
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec4 view; out vec2 q; flat out vec4 c; void main(){ q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vec2 d=a.zw; float l=length(d); vec2 t=l>1e-4?d/l:vec2(1,0); float r=b.w; vec2 p=a.xy+t*q.x*(r+l*.5)+vec2(-t.y,t.x)*q.y*r; c=vec4(b.rgb,1.); gl_Position=vec4((p-view.xy)/view.zw,0.,1.); }`;
export const SPARK_FS = H + `in vec2 q; flat in vec4 c; out vec4 o; void main(){ float g=max(0.,1.-dot(q,q)); o=vec4(c.rgb*g*g,0.); }`;

// ------------------------------------------------------------------ 格子流体（Stable Fluids）
const SIMH = H + `in vec2 uv; uniform vec2 cell; uniform vec2 size; uniform float dt; `;
export const S = {
  advect: SIMH + `uniform sampler2D vel,src,obs; uniform vec4 fade; out vec4 o; void main(){ vec2 v=texture(vel,uv).xy; vec2 p=uv-v*dt/size; vec2 v2=texture(vel,p).xy; p=uv-(v+v2)*.5*dt/size; o=texture(src,p)*fade; if(texture(obs,uv).b>.5) o*=.85; if(p.x<0.||p.x>1.||p.y>1.) o=vec4(0.); }`,
  force: SIMH + NOISE + `uniform sampler2D vel,den; uniform vec4 k; uniform vec2 wind; uniform float time; out vec4 o; 
    float curl(vec2 u){ return (texture(vel,u+vec2(cell.x,0)).y-texture(vel,u-vec2(cell.x,0)).y)-(texture(vel,u+vec2(0,cell.y)).x-texture(vel,u-vec2(0,cell.y)).x); }
    void main(){ vec2 v=texture(vel,uv).xy; vec4 d=texture(den,uv); v.y+=dt*(d.g*k.x+d.b*k.w-d.r*k.y); 
      float c=curl(uv); vec2 g=vec2(abs(curl(uv+vec2(cell.x,0)))-abs(curl(uv-vec2(cell.x,0))),abs(curl(uv+vec2(0,cell.y)))-abs(curl(uv-vec2(0,cell.y)))); g/=length(g)+1e-3; v+=k.z*dt*c*vec2(g.y,-g.x);
      float m=clamp(d.r+d.g+d.b,0.,1.); v+=dt*(wind+ (vec2(vn(uv*22.+time*.7),vn(uv*22.+40.-time*.6))-.5)*5.)*m; float l=length(v); if(l>22.) v*=22./l; o=vec4(v,0.,1.); }`,
  div: SIMH + `uniform sampler2D vel,obs; out vec4 o; vec2 V(vec2 u){ vec4 b=texture(obs,u); return b.a>.5?b.xy:texture(vel,u).xy; } void main(){ o=vec4(.5*(V(uv+vec2(cell.x,0)).x-V(uv-vec2(cell.x,0)).x+V(uv+vec2(0,cell.y)).y-V(uv-vec2(0,cell.y)).y),0.,0.,1.); }`,
  jacobi: SIMH + `uniform sampler2D p,dv,obs; out vec4 o; float P(vec2 u,float c){ if(texture(obs,u).a>.5) return c; if(u.x<0.||u.x>1.||u.y>1.) return 0.; return texture(p,u).r; } void main(){ float c=texture(p,uv).r; o=vec4((P(uv+vec2(cell.x,0),c)+P(uv-vec2(cell.x,0),c)+P(uv+vec2(0,cell.y),c)+P(uv-vec2(0,cell.y),c)-texture(dv,uv).r)*.25,0.,0.,1.); }`,
  grad: SIMH + `uniform sampler2D p,vel,obs; out vec4 o; float P(vec2 u,float c){ return texture(obs,u).a>.5?c:texture(p,u).r; } void main(){ vec4 b=texture(obs,uv); if(b.a>.5){ o=vec4(b.xy,0.,1.); return; } float c=texture(p,uv).r; vec2 v=texture(vel,uv).xy-.5*vec2(P(uv+vec2(cell.x,0),c)-P(uv-vec2(cell.x,0),c),P(uv+vec2(0,cell.y),c)-P(uv-vec2(0,cell.y),c)); o=vec4(v*.999,0.,1.); }`,
};
export const SPLAT_VS = `#version 300 es
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec4 view; uniform int mode; out vec2 q; flat out vec4 c; void main(){ q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; c=mode==0?vec4(a.w,b.x,0.,0.):vec4(b.y,b.z,b.w,0.); gl_Position=vec4((a.xy+q*a.z-view.xy)/view.zw,0.,1.); }`;
export const SPLAT_FS = H + `in vec2 q; flat in vec4 c; out vec4 o; void main(){ float g=max(0.,1.-dot(q,q)); o=c*g*g; }`;

// ------------------------------------------------------------------ ポスト処理
export const DOWN_FS = H + `in vec2 uv; uniform sampler2D t; uniform float first; out vec4 o; void main(){ vec2 e=1./vec2(textureSize(t,0)); vec3 c=vec3(0.); for(int y=-1;y<=1;y+=2)for(int x=-1;x<=1;x+=2) c+=min(texture(t,uv+vec2(x,y)*e).rgb,vec3(24.)); c*=.25; if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.95,2.8,l); } o=vec4(c,1.); }`;
export const UP_FS = H + `in vec2 uv; uniform sampler2D t; out vec4 o; void main(){ vec2 e=1./vec2(textureSize(t,0)); vec3 c=texture(t,uv).rgb*4.; c+=(texture(t,uv+vec2(e.x,0)).rgb+texture(t,uv-vec2(e.x,0)).rgb+texture(t,uv+vec2(0,e.y)).rgb+texture(t,uv-vec2(0,e.y)).rgb)*2.; c+=texture(t,uv+e).rgb+texture(t,uv-e).rgb+texture(t,uv+vec2(e.x,-e.y)).rgb+texture(t,uv+vec2(-e.x,e.y)).rgb; o=vec4(c/16.,1.); }`;
export const FINAL_FS = H + NOISE + `
in vec2 uv; uniform sampler2D hdr,bloom,g0,g1,sdf,vel; uniform int pass; uniform float exposure,vig,time; uniform vec4 view; out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c;
  if(pass==1){ vec4 a=texture(g0,uv); c=mix(vec3(.05),a.rgb/max(a.a,.001),a.a); }
  else if(pass==2){ vec4 a=texture(g1,uv); vec2 n=a.rg/max(a.a,.001)*2.-1.; c=a.a<.01?vec3(.5,.5,1.)*.25:vec3(n*.5+.5,sqrt(max(0.,1.-dot(n,n)))*.5+.5); }
  else if(pass==3){ float d=texture(sdf,uv).r; c=mix(vec3(.05,.12,.25),vec3(.98,.72,.35),exp(-d*.9)); c*=.72+.28*smoothstep(-.7,.7,cos(d*26.)); if(d<.03) c=vec3(1.); }
  else if(pass==7){ vec2 v=texture(vel,uv).xy; float l=length(v); float a=atan(v.y,v.x); c=(.5+.5*cos(a+vec3(0.,2.1,4.2)))*clamp(l*.35,0.,1.); }
  else if(pass==4||pass==5||pass==6||pass==8) c=pow(clamp(texture(hdr,uv).rgb,0.,1.),vec3(.6));
  else { c=texture(hdr,uv).rgb+texture(bloom,uv).rgb*.30; c=aces(c*exposure); c=pow(c,vec3(1./2.2)); vec2 q=uv-.5; c*=1.-vig*smoothstep(.25,.95,length(q*vec2(1.,.9))*1.35); c+=(h21(gl_FragCoord.xy+fract(time)*61.)-.5)*.022; }
  o=vec4(c,1.); }`;

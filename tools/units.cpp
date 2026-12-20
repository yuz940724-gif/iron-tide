// Tide | original orthographic unit modeller and rasterizer
// Coordinates x = bow, y = starboard, z = height. Camera elevation = 30 deg.
#include <cmath>
#include <algorithm>
#include <vector>
#include <cstdio>
#include <string>
#include <cstdint>
#include <cstdlib>
using namespace std;
constexpr double PI=3.141592653589793, sq=.866025403784;
struct V {
 double x,y,z;
 V operator+(V b) const {return {x+b.x,y+b.y,z+b.z};}
 V operator-(V b) const {return {x-b.x,y-b.y,z-b.z};}
 V operator*(double b) const {return {x*b,y*b,z*b};}
 double dot(V b) const {return x*b.x+y*b.y+z*b.z;}
 V cross(V b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
 V unit()const{return *this*(1/sqrt(max(.00000001,dot(*this))));}
};
using C=V;
using Path=vector<V>;
C rgb(int n){return {double(n>>16),double((n>>8)&255),double(n&255)};}
#ifndef TIDE_MODELS
void joint(int, double=0, double=0) {}
#endif
struct Tri {V a,b,c;C color;
#ifdef TIDE_MODELS
 Joint part=currentJoint;
#endif
};
vector<Tri> tris;
void tri(V a,V b,V c,C co){tris.push_back({a,b,c,co});}
void quad(V a,V b,V c,V d,C co){tri(a,b,c,co);tri(c,d,a,co);}
void fan(const Path& p,C co){
 V cen={0,0,0}; for(auto v:p)cen=cen+v;cen=cen*(1./p.size());
 for(int i=0;i<p.size();i++)tri(cen,p[i],p[(i+1)%p.size()],co);
}
void band(const Path& a,const Path& b,C co){
 for(int i=0;i<a.size();i++){int j=(i+1)%a.size();quad(a[i],b[i],b[j],a[j],co);}
}
void plate(Path p,double h,C co){
 auto q=p;for(auto& v:q)v.z+=h;fan(p,co);fan(q,co);band(p,q,co);
}
void slab(double x,double y,double z,double l,double w,double h,C co,double bevel=0,double cut=0){
 double b=min({bevel,h*.8,w*.375,l*.375}),c=max(cut,b);
 auto rim=[&](double t,double r){
  double a=l/2-r,d=w/2-r,k=min({a*.92,d*.92,max(0.,c-r*.58)});
  return Path{{x-a+k,y-d,t},{x+a-k,y-d,t},{x+a,y-d+k,t},{x+a,y+d-k,t},{x+a-k,y+d,t},{x-a+k,y+d,t},{x-a,y+d-k,t},{x-a,y-d+k,t}};
 };
 if(!c){plate({{x-l/2,y-w/2,z},{x+l/2,y-w/2,z},{x+l/2,y+w/2,z},{x-l/2,y+w/2,z}},h,co);return;}
 auto p=rim(z,0),q=rim(z+h-b,0);fan(p,co);band(p,q,co);
 if(b){auto u=rim(z+h,b);band(q,u,co*1.09);q=u;}fan(q,co);
}
void rod(V p,V q,double rad,C co,int n=8,double r2=-1){
 if(r2<0) r2=rad;
 V u=(q-p).unit(),a=u.cross(fabs(u.z)<.98?V{0,0,1}:V{0,1,0}).unit(),b=u.cross(a);
 Path r,s;for(int i=0;i<n;i++){double t=2*PI*(i+.5)/n;V v=a*cos(t)+b*sin(t);r.push_back(p+v*rad);s.push_back(q+v*r2);}
 band(r,s,co);fan(r,co*.85);fan(s,co);
}
void cyl(double x,double y,double z,double r,double h,C co,int n=10,double r2=-1){rod({x,y,z},{x,y,z+h},r,co,n,r2);}
void along(double x,double y,double z,double l,double r,C co,int n=10,double r2=-1){rod({x,y,z},{x+l,y,z},r,co,n,r2);}
void ball(double x,double y,double z,double a,double b,double c,C co,int n=10,int m=7){
 Path prev;
 for(int j=0;j<=m;j++){double k=PI*j/m;Path ring;for(int i=0;i<n;i++){double t=2*PI*i/n;ring.push_back({x+a*cos(t)*sin(k),y+b*sin(t)*sin(k),z+c*cos(k)});}
 if(j)band(prev,ring,co);prev=ring;}
}
struct S{double x,w,b,t,top=0,mid=0;};
// Hull cross-sections. The top and chine width may be varied independently.
void hull(const vector<S>& rows,C co){
 Path prev;
 for(auto v:rows){
 double x=v.x,y=v.mid,w=v.w*.5,t=v.t,b=v.b,r=(v.top>0?v.top:v.w*.75)*.5,mid=b+(t-b)*.45;
 Path ring{{x,y-w*.82,b},{x,y-w,mid},{x,y-r,t},{x,y+r,t},{x,y+w,mid},{x,y+w*.82,b}};
 if(prev.size()){band(prev,ring,co);}else fan(ring,co);prev=ring;
 }fan(prev,co);
}
const C iron=rgb(0x475464),charcoal=rgb(0x253141),rubber=rgb(0x191f27),black=rgb(0x0b111a),silver=rgb(0xb4c1c7),steel=rgb(0x7a8892),white=rgb(0xe7e9da),gold=rgb(0xf2ad15),brown=rgb(0x8a562e),glass=rgb(0x17496a),neon=rgb(0x65ddfa),hot=rgb(0xff411b),pale=rgb(0xffe5a0);
C blue,light,dark;
void team(int id){blue=id?rgb(0xd73323):rgb(0x1873d3); light=id?rgb(0xff6641):rgb(0x44baf5);dark=id?rgb(0x8c231c):rgb(0x194991);}
const V eye{0,sq,.5},up{0,-.5,sq};
V sun=V{-.66,-.26,.85}.unit(),sunx=V{1,0,-sun.x/sun.z}.unit(),suny=sun.cross(sunx),halfway=(sun+eye).unit();
struct Pixel { V p; C color; float z=-999; };
V shade(V n,C co){
 if(n.dot(eye)<0)n=n*(-1.);
 double dif=max(n.dot(sun),0.),s=pow(max(0.,n.dot(halfway)),15.);
 double l=.56+.14*n.z+.56*dif+.07*max(n.x,0.);
 double gl=(10+co.z*.38)*s+pow(max(0.,1.-abs(n.dot(eye))),4.)*21;
 return co*l+V{gl+dif*9,gl,gl+6-7*dif};
}
template<class F>void raster(V a,V b,V c,int w,int h,F plot){
 auto p=b-a,q=c-a;double den=p.x*q.y-p.y*q.x;
 if(abs(den)<.0001)return;
 double inv=1./den;
 int x0=max(0,int(floor(min({a.x,b.x,c.x})))),x1=min(w-1,int(ceil(max({a.x,b.x,c.x}))));
 int y0=max(0,int(floor(min({a.y,b.y,c.y})))),y1=min(h-1,int(ceil(max({a.y,b.y,c.y}))));
 for(int j=y0;j<=y1;j++)for(int i=x0;i<=x1;i++){
 double u=((i-a.x)*q.y-(j-a.y)*q.x)*inv,v=((j-a.y)*p.x-(i-a.x)*p.y)*inv;
 if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)plot(i,j,u,v,a.z+p.z*u+q.z*v);
 }
}
int clampByte(double x){return int(clamp(x+.5,0.,255.));}
void render(unsigned char* out,int W,int H,int AX,int AY,int angle,int ss,bool ground){
 int n=ss*2,w=W*ss,h=H*ss,S=160*4;
 vector<Pixel> px(w*h);vector<float> sh(S*S,-999);
 auto shadow=[&](V p){return V{p.dot(sunx)*4+.5*S,p.dot(suny)*4+.5*S,p.dot(sun)};};
 double t=angle*PI/8,c=cos(t),s=sin(t);
 auto rot=[&](V a){return V{a.x*c-a.y*s,a.x*s+a.y*c,a.z};};
 auto proj=[&](V a){return V{a.x*n+AX*ss,-a.dot(up)*n+AY*ss,a.dot(eye)};};
 for(const auto& fa:tris){
 V a=rot(fa.a),b=rot(fa.b),d=rot(fa.c),u=b-a,v=d-a;
 auto color=shade(u.cross(v).unit(),fa.color);
 raster(proj(a),proj(b),proj(d),w,h,[&](int i,int j,double p,double q,double z){
 Pixel& pix=px[i+j*w];
 if(z>pix.z)pix={a+u*p+v*q,color,float(z)};
 });
 raster(shadow(a),shadow(b),shadow(d),S,S,[&](int i,int j,double,double,double z){
 auto &dep=sh[i+j*S];dep=max(dep,float(z));
 });
 }
 auto lightAt=[&](V p,bool g){
 V a=shadow(p);int x=round(a.x),y=round(a.y);
 if(x<3||y<3||x>S-4||y>S-4)return 1.;
 double blocked=0;
 for(int iy=-1;iy<=1;iy++)for(int ix=-1;ix<=1;ix++){
 float dep=sh[x+(y+iy*(g?3:1))*S+ix*(g?3:1)];
 if(dep>a.z+(g?.22:.54))blocked+=1;
 }return 1-blocked/9.;
 };
 constexpr int dx[]={0,1,1,1,0,-1,-1,-1},dy[]={-1,-1,0,1,1,1,0,-1};
 for(int j=0;j<H;j++)for(int i=0;i<W;i++){
 C color={};double alpha=0;
 for(int b=0;b<ss;b++)for(int a=0;a<ss;a++){
 int x=i*ss+a,y=j*ss+b;Pixel &pix=px[x+y*w];
 if(pix.z<-500){
 if(ground){
 V pos{(x-AX*ss)/double(n),(y-AY*ss)*2./n,0};
 double op=(1-lightAt(pos,true))*.43;
 color=color+V{9,11,16}*op;alpha+=op;
 } continue;
 }
 double f=lightAt(pix.p,false);
 double contact=0,outline=0;
 for(int k=0;k<8;k++){
 for(int reach=0;reach<2;reach++){
 int l=reach?n*2:ss;
 int r=x+dx[k]*l,u=y+dy[k]*l;
 if(r<0||u<0||r>=w||u>=h) continue;
 float sum=px[r+u*w].z-pix.z;
 if(sum>l*1.6/n)contact+=reach?.031:.046;
 if(!reach&&sum< -1.5)outline+=sum< -500?.157:.055;
 }}
 unsigned hash=(x/ss+19)*23156783u^(y/ss+47)*970297u;hash=(hash^(hash>>13))*1274126177u;
 double noise=((hash>>24)/255.-.5)*.091;
 double dark=(1-min(.54,contact+outline))*(.63+.37*f)*(.9+.1*clamp(pix.p.z/5.,0.,1.)+noise);
 color=color+pix.color*dark;alpha++;
 }
 if(alpha)color=color*(1./alpha);
 *out++=clampByte(color.x);*out++=clampByte(color.y);*out++=clampByte(color.z);*out++=clampByte(255*alpha/(ss*ss));
 }
}


// Per-vehicle detailing library
void louver(double x,double y,double z,double l,double w,int n=5,C co=iron){
 slab(x,y,z,l+.6,w+.7,.42,co,.18);
 slab(x,y,z+.4,l,w,.15,black);
 for(int i=0;i<n;i++) slab(x+(i+.5-n/2.)*l/n,y,z+.51,l/n*.46,w,.35,co*1.18,.14);
}
void hatch(double x,double y,double z,double r,C co){
 cyl(x,y,z,r,.5,charcoal,12);cyl(x,y,z+.43,r*.93,.82,co,12,r*.82);
 slab(x-.55*r,y,z+1.17,r*.38,r*.94,.45,silver,.18);
 slab(x+r*.4,y,z+1.21,.5,r*.9,.47,iron);
}
void antenna(double x,double y,double z,double len=9){
 cyl(x,y,z,.81,1.65,iron);rod({x,y,z+1},{x-1.1,y,z+len},.28,charcoal,6,.13);
 cyl(x-1.1,y,z+len-.23,.38,.64,gold,6);
}
void starLamp(double x,double y,double z,C co=white,double r=.84){
 along(x-.9,y,z,1.1,r+.45,rubber);
 along(x+.17,y,z,.45,r,co*1.26,8);
 cyl(x+.12,y,z+r/2.,r*.72,.3,co*1.26);
}
void tracks(double x,double l,double w,double r=3.4,double d=5,bool covered=true){
 slab(x,0,.9,l-3,w-d,4.8,rubber,1,2);
 int cnt=round((l-2)/(2*r));
 double sp=(l-2*r)/(cnt-1);
 for(double i:{-1.,1.}){
 double y=i*(w-d)/2;
 slab(x,y,.25,l,d,r*2,rubber,1,1.4);
 for(int k=0;k<cnt;k++){
  double u=x+(k-(cnt-1)*.5)*sp;
  rod({u,y,r},{u,y+i*(d/2+.16),r},r*.98,black,10);
  rod({u,y+i*(d/2+.12),r},{u,y+i*(d/2+.43),r},r*.79,steel*.85,10,r*.64);
  rod({u,y+i*(d/2+.39),r},{u,y+i*(d/2+.51),r},r*.53,charcoal,9);
  rod({u,y+i*(d/2+.48),r},{u,y+i*(d/2+.68),r},r*.27,silver,8);
 }
 for(int k=0;k<int(l/2);k++)slab(x-l*.5+1+k*2,y,.1,.96,d+.56,.9,iron*.9,.23);
 for(double f:{1.,-1.})for(int k=0;k<int(r);k++)slab(x+f*l*.5,y,1+k*2,1.1,d,.78,iron,.15);
 if(covered){
 slab(x,y,r*1.73,l+1,d+1.35,1.23,iron,.4,.7);
 int links=round(l/7.);
 for(int k=0;k<links;k++){
  double cx=x+(k-(links-1)*.5)*l/links;
  slab(cx,y,r*1.4,l/links-.31,d+1.6,3.7,k==1?steel:blue,.79,.62);
  slab(cx,y+i*(d/2+.83),r*1.54,l/links*.62,.58,.87,k==1?gold:dark,.12);
  if(k==links-2)slab(cx,y,r*1.4+3.65,1.61,d+.07,.24,white);
 }
 }
 }
}
void wheel(double x,double y,double h,double r,double w){
 double i=y>0?1:-1;auto wid=[&](double a,double b,double rad,C co,double rad2=-1){rod({x,y+i*a,h},{x,y+i*b,h},rad,co,12,rad2);};
 wid(-w*.5,w*.41,r,rubber);
 wid(w*.41,w*.53,r,charcoal,r*.87);
 wid(w*.51,w*.56,r*.68,black);
 wid(w*.55,w*.59,r*.52,silver,r*.45);
 wid(w*.58,w*.64,r*.3,iron);
 for(int a=0;a<12;a++){
 double t=a*PI/6;V v{x+cos(t)*r,y,h+sin(t)*r};
 rod(v+V{0,-w*.43,0},v+V{0,w*.43,0},.46,rubber*1.49,5);
 }
}
void wheels(vector<double> positions,double w,double r,double d){
 for(double i:{-1.,1.})for(double u:positions)wheel(u,i*(w-d)*.5,r,r,d);
}
void cannon(double x,double y,double z,double l,double r=1.38){
 along(x,y,z,l,r*.83,steel,10,r*.66);
 along(x,y,z,l*.3,r*1.62,iron,10,r*1.31);
 along(x+.7,y,z,l*.19,r*1.74,blue,10);
 along(x+l*.55,y,z,1.86,r*1.15,charcoal);
 along(x+l*.69,y,z,.95,r,silver);
 along(x+l*.85,y,z,l*.16,r*1.27,iron);
 along(x+l*.85,y,z,.76,r*1.31,silver);
 along(x+l,y,z,.32,r*1.1,charcoal);
 along(x+l+.1,y,z,.3,r*.74,black);
}
void tank(bool large){
 double l=large?49:41,w=large?30:24,r=large?3.8:3.25;
 tracks(0,l,w,r,large?6:5);
 double z=large?12:10.2;
 hull({{-l*.5,w*.67,3,z-1},{-l*.41,w*.72,3,z},{l*.23,w*.82,3,z},{l*.5,w*.63,4,z-3}},blue);
 slab(-1,0,z-1.9,l*.71,w*.75,1.84,iron,.5,1.6);
 louver(-l*.365,0,z-.25,l*.183,w*.46,5,steel*.78);
 for(double i:{-1.,1.}){
  along(-l*.524,w*.236*i,z-.29,5,1.2,iron);
  slab(-l*.505,w*.36*i,z-3,.68,2,1,hot);
  starLamp(l*.49,w*.36*i,z-2,pale);
  slab(l*.28,w*.22*i,z-.41,4.1,2.1,.86,dark,.34);
  cyl(l*.152,w*.34*i,z,1.15,1.2,steel);
 }
 slab(l*.235,0,z-.29,4.1,5.52,1.6,dark,.66);
 slab(l*.259,0,z+.85,2,4.9,.67,neon,.18);
 joint(1,-.5);
 double rt=large?10:8;
 cyl(-.5,0,z-.41,rt,1.78,charcoal,14);
 cyl(-.5,0,z+1.25,rt-.5,.76,steel,14);
 double tz=z+1.9;
 if(!large){
 hull({{-12,14,tz,tz+4,12},{-8,16,tz-.1,tz+5.95,13},{3,19,tz-.4,tz+5.88,13},{10,11,tz+.1,tz+3.5,9}},blue);
 slab(-9,0,tz+.42,8.4,17,3.11,dark,.7,1);
 slab(-9,0,tz+3.3,6.7,14.9,2.25,blue,.64,1);
 for(double i:{-1.,1.}){
  for(int k=0;k<3;k++)slab(-4+k*3.92,i*(8-k*.22),tz+.23,3.65,2.5,3.86,k==0?blue*.81:blue,1);
  for(int k=0;k<3;k++)rod({-8-k*1.7,i*7.4,tz+3},{-9-k*1.54,i*8.75,tz+5.56},.81,iron);
 }
 slab(-8,0,tz+5.36,2.3,13.8,.44,white);
 hatch(-2,-2.93,tz+5.85,3.3,blue*.66);
 slab(2.8,3.61,tz+5.15,3.6,3.7,1.98,charcoal,.41);
 slab(3.51,3.61,tz+7.08,1.2,2.98,.21,neon);
 antenna(-11,-5,tz+4);
 cannon(7.8,0,tz+2.91,28,1.37);
 }else{
 slab(-1,0,tz-.4,27,24,6.28,blue,2.12,4.2);
 slab(-6,0,tz+4.4,17.5,19.9,3.3,blue,1,2.4);
 for(double i:{-1.,1.}){
  slab(4,i*8.6,tz+.6,15.3,6,5.48,blue,1.52,1.75);
  slab(-8,i*9.4,tz+2.98,9.87,5.5,5.17,dark,1.1);
  for(int n=0;n<2;n++){
    along(-12,i*(8.2+n*2.2),tz+8.27,8.2,.89,steel);
    along(-6,i*(8.2+n*2.2),tz+8.27,2.3,1.06,gold);
  }
  for(int n=0;n<3;n++) slab(-8.5+n*7.31,i*11.92,tz+.29,6.81,3.8,5.11,n==0?steel:blue,.83,1);
  cannon(10,i*3.3,tz+3.12,32.4,1.72);
 }
 slab(-6,0,tz+7.5,2.81,13.1,.35,white);
 hatch(-3.2,-2.68,tz+7.54,3.71,steel);
 slab(2,3.42,tz+7.12,3.2,3.11,2.4,charcoal,.9);
 along(2,3.42,tz+9.07,9.55,.51,iron);
 antenna(-10,4,tz+7.32,10.4);
 }
}


// Six-wheel family and engineering platforms
void headlights(double x,double y,double z){
 for(double i:{-1.,1.}){starLamp(x,i*y,z);starLamp(x,i*(y-1.61),z,gold,.57);}
}
void cab(double x,double y,double z,double l,double w,double h,C paint){
 // Windscreen is sandwiched between the bonnet and the raised roof.
 auto X=[&](double f){return x+l*f;};
 auto Z=[&](double f){return z+h*f;};
 slab(x,y,z,l,w,h*.51,paint,.68,1.1);
 hull({{X(-.45),w*.94,Z(.4),Z(.94),w*.85,y},{X(.2),w*.96,Z(.4),Z(.94),w*.86,y},{X(.46),w*.92,Z(.43),Z(.53),w*.87,y}},glass);
 for(double i:{-1.,1.}){
  slab(X(-.39),y+i*w*.434,Z(.46),l*.18,w*.1,h*.51,paint,.47);
  rod({X(.45),y+i*w*.44,Z(.49)},{X(.18),y+i*w*.421,Z(.95)},.58,paint);
  slab(X(-.01),y+i*w*.49,Z(.34),l*.46,.81,h*.18,paint,.22);
  rod({X(.3),y+i*w*.49,Z(.57)},{X(.22),y+i*(w*.5+1.16),Z(.73)},.28,steel);
  slab(X(.22),y+i*(w*.5+1.16),Z(.73),.68,1.54,1.04,rubber,.18);
 }
 rod({X(.48),y,Z(.51)},{X(.19),y,Z(.95)},.38,iron);
 rod({X(.275),y-w*.42,Z(.834)},{X(.275),y+w*.42,Z(.834)},.31,neon);
 slab(X(-.105),y,Z(.86),l*.735,w*.957,h*.14,paint,.63,1.13);
 slab(X(.497),y,Z(.15),.6,w*.54,h*.31,charcoal,.14);
 for(int i=-2;i<=2;i++)slab(X(.5)+.32,y+i*w*.086,Z(.17),.24,.46,h*.26,silver);
}
void scout(){
 slab(0,0,2.8,39,15,4.5,rubber,.61,1.65);
 slab(0,0,5.4,41,16,5.22,blue,.82,1.61);
 wheels({-12.5,12.5},20.5,4.87,4.7);
 cab(1.6,0,6.52,17,16.5,9.8,blue);
 for(double i:{-1.,1.}){
  for(double k:{-12.5,12.5})slab(k,i*8.28,9.3,12.2,4.41,1.85,blue,.64,1.41);
  slab(-.55,i*7.83,3.79,10.7,2.9,1.32,iron,.32);
  slab(-13.8,i*5.9,10.52,9,2.88,2.66,steel,.51);
  slab(-6.3,i*7.26,10.14,1.83,3.31,3.31,white,.54);
  cyl(-6.58,i*4.25,14.27,.86,1.2,gold);
 }
 along(-22.93,0,10,3.8,4.28,rubber);
 along(-23.27,0,10,.51,2.52,iron);
 along(-23.61,0,10,.49,1.2,silver);
 slab(-13.18,0,10.1,10,10,.72,charcoal);
 louver(14,0,10.59,8.81,9.41,5,iron);
 slab(20.4,0,4.2,2.31,18.25,1.82,steel,.56);
 headlights(20.3,6.3,8.2);
 joint(1,-1);
 cyl(-1.,0,16.19,4.82,1.,charcoal);
 cyl(-1.,0,16.98,3.92,1.51,blue,10,3.2);
 slab(.55,0,18.2,6.15,3.25,2.64,iron,.41);
 along(3.13,0,19.41,10.05,.83,charcoal);
 along(12.67,0,19.41,1.85,1.02,steel);
 joint(0);
 antenna(-14.22,6.1,12.96,10.13);
}
void miner(bool full){
 // Open-cast hauler, glazed cab to port and a weathered split dump gate.
 slab(0,0,4.5,56,20,7,iron,1.1);
 wheels({-22.,-7.21,20.32},31.5,7.31,6.54);
 slab(0,0,13.2,59,31,3.6,blue,.87,1.43);
 cab(21,-6.8,15.93,16.1,14,13.9,blue);
 slab(21,7.54,16.34,15.5,13.54,5.67,blue,1.17);
 louver(21,7.53,21.82,11,10.5,7,steel);
 cyl(20.34,-10.74,29.77,1.15,1.69,gold);
 slab(31,0,7.5,3.14,27.16,3.86,steel,.6);
 slab(30,0,11,3.19,18.4,3.9,charcoal,.42);
 for(double i:{-1.,1.}){
  cyl(11.7,i*11.65,16,1.15,14.07,iron);
  cyl(11.7,i*11.65,29.57,1.31,1.52,silver);
  slab(30.4,i*10.7,14.35,1.28,8.3,3.65,blue,.42);
  starLamp(30.87,i*11.74,16.,white,1.2);
  starLamp(30.87,i*8.85,16.,gold,.85);
  slab(-11,i*15.5,11.34,8.8,2.,2.32,iron,.29);
  slab(-10.71,i*14.76,16.81,40.8,2.41,9.24,gold,.65,1.08);
  for(int a=0;a<5;a++)rod({-29.8+a*7.96,i*15.34,16.83},{-27.4+a*7.96,i*16.66,25.4},1.22,a%3==0?blue:gold*.84,5);
  slab(-10.85,i*15.01,25.77,42,3.52,1.08,steel,.21);
 }
 slab(-10.93,0,16.73,40.7,27,2.05,brown*.8);
 for(int i=0;i<10;i++)slab(-29.+3.84*i,0,18.66,1.6,26.22,.42,brown);
 slab(8.7,0,17,2.,30,11.3,gold,.6);
 slab(9.83,0,27.77,6.3,32,1.52,gold,.59);
 slab(-30.67,0,17,2.4,31,8.91,blue,.52);
 for(int i=-2;i<=2;i++)slab(-31.97,i*5.94,17.8,1.25,1.54,7.78,blue*.83,.32);
 slab(-31.32,0,24.46,2.8,31,1.25,gold,.4);
 if(full){
  for(int a=0;a<7;a++)for(int b=0;b<4;b++){
    int v=a*13+b*37; double zz=23.2+sin(a*.54)*(b==0||b==3?1:4.72);
    ball(-27+a*5.24+.73*cos(v),-9+b*6+.95*sin(v),zz,4.,4.,3.5+sin(3*v),v%4==0?pale:v%3==0?gold*.84:gold*1.18,6,4);
  }
 }
}
void mcv(){
 // Road-mobile construction centre with a folded double truss.
 slab(0,0,5.09,84,23,6.,charcoal,1.2,2.24);
 wheels({-34,-20,12,28},35.4,6.87,7.);
 slab(.25,0,12.1,84.5,34,4.6,blue,1.08,1.65);
 for(double i:{-1.,1.}){
  slab(-5,i*14.46,4.31,15,6.91,8.9,steel,.83);
  louver(-17.9,i*12.13,27.8,16.5,6.8,8,silver);
  slab(2.12,i*13.2,16.4,16.,7.68,5.72,blue,1.16);
  along(7.28,i*12.32,22.22,9.66,2.51,steel);
  cyl(17.6,i*13.7,15.2,1.76,14.21,iron);
  cyl(17.6,i*13.7,29.01,2.08,2.1,silver);
  cyl(34,i*10.72,32.65,1.43,2.25,hot);
  for(double xx:{-40.,14.64}){
   cyl(xx,i*16,10.38,2.02,11.84,iron);
   cyl(xx,i*16,18.01,2.27,3.11,gold);
   cyl(xx,i*16,8.1,2.74,2.54,silver);
  }
  slab(40,i*12.43,9.85,3.84,8.33,5.12,blue,.77);
  starLamp(42.12,i*12.65,12.3,pale,1.54);
 }
 cab(30.,0,15.,23.6,31.56,18.21,blue);
 slab(39,0,7.5,6.53,33.7,3.21,iron,.63,1.3);
 slab(41,0,8.1,3.87,27.3,1.85,gold,.33);
 hatch(30.1,-4.2,33,3.51,steel);
 slab(-19.3,0,16.11,36.4,31.1,11.65,blue,1.23,1.54);
 for(double i:{-1.,1.}){
  for(int k=0;k<4;k++)slab(-32.6+k*8.75,i*15.55,16.8,8.07,1.26,9.32,k==1?white:dark,.51);
  for(int k=0;k<4;k++)slab(-32.6+k*8.75,i*15.8,18.06,6.32,1.22,5.44,blue,.41);
 }
 cyl(-24.6,0,27.2,9.44,2.4,charcoal);
 cyl(-24.6,0,29.3,8.24,2.3,steel);
 slab(-27.4,0,31,17.,16.27,7.1,blue,1.26,2.66);
 hatch(-30,0,38,4.1,dark);
 antenna(-24.7,-6.41,37.21,11.24);
 for(double i:{-1.,1.}){
  // Parallel diagonal braces of the folded gantry.
  rod({-24,i*5.1,31},{22,i*3.21,35},1.42,gold,6);
  rod({-24,i*5.1,40},{22,i*3.21,40},1.42,gold,6);
  for(int k=0;k<8;k++){
   double a=-23.7+5.62*k,b=a+5.62;
   rod({a,i*(5.09-.22*k),k%2==0?31.6+k*.42:40},{b,i*(4.87-.22*k),k%2==0?40:32.+k*.42},.81,gold*.8,6);
  }
 }
 for(int k=0;k<7;k++)rod({-23.+k*7.4,-4.96+k*.29,40},{-23.+k*7.4,4.96-k*.29,40},.71,k%2?gold:iron);
 along(-9,0,37.27,36.,1.94,steel);
 slab(21.6,0,34.4,4.12,8.71,6.5,gold,.87);
 slab(24.3,0,35,2.56,6.93,4.87,charcoal,.62);
 antenna(-36,9.66,27.21,13.1);
}
void siege(){
 tracks(0,42,24);
 slab(-2.7,0,7.74,35.6,20.,4.22,blue,1.2,1.67);
 hull({{8,17,5,11.68},{21.,16.,4.1,8.09,13}},blue);
 hatch(10.,-5.11,11.4,3.1,steel);
 louver(-14.47,0,11.71,8.84,12.8,5,iron);
 joint(1,-5.42);
 cyl(-5.42,0,11.48,9.,2.52,charcoal);
 slab(-6.,0,13.,21.,20.51,4.,steel,.78,1.09);
 for(double i:{-1.,1.}){
  slab(-6,i*7.22,14.55,20.8,7.86,9.,blue,1.52,2.4);
  slab(-14,i*7.22,16.36,4.1,8.65,6.1,dark,1.04);
  slab(-7.,i*7.22,23.42,2.77,5.1,.36,white);
  cyl(-3.,i*8.72,23.1,1.07,1.39,gold);
  joint(0);
  starLamp(20.5,i*8.01,7.6);
  slab(-21.2,i*8.,4.57,3.4,6.57,7.36,iron,.51);
  rod({-22.72,i*9.11,4.22},{-18.7,i*9.11,12.81},1.13,silver);
  joint(1,-5.42);
 }
 antenna(-12,9.21,22.03,10.74);
 rod({-13.75,0,18},{40.5,0,34.8},2.37,steel,12,1.12);
 rod({-15.18,0,17.44},{6.,0,24.4},4.41,iron,10,3.7);
 rod({-5.15,0,20.57},{4.2,0,23.78},4.55,blue,10,4.);
 rod({9,0,25.04},{14,0,26.59},2.67,charcoal,10,2.24);
 rod({28,0,30.94},{29.81,0,31.5},1.98,iron);
 rod({34.65,0,33.01},{41.12,0,35.1},2.14,charcoal,8,2.81);
 rod({40.81,0,35.02},{41.5,0,35.24},1.73,black);
}
void flakcar(){
 slab(0,0,4.4,49,19,5.93,iron,.9,1.23);
 wheels({-17,-6,16},24.7,5.35,5.27);
 slab(.56,0,9.84,49.25,24.41,3.3,blue,.74,1.7);
 cab(16.4,0,10.6,15.6,20.84,10.3,blue);
 headlights(24.5,9.88,12.41);
 louver(14.4,-4.8,20.86,5.87,7.24,4,iron);
 hatch(14.4,4.2,20.84,3.43,dark);
 joint(1,-8);
 cyl(-8,0,12.36,10.7,2.89,steel);
 slab(-9,0,14.54,16.7,15.62,8.54,blue,1.7,2);
 for(double i:{-1.,1.}){
  slab(-8.8,i*8.62,16.1,14.,6.8,7.62,dark,1.,1.);
  for(int k=0;k<2;k++){
   double y=i*(7.+k*3.4);
   rod({-6.5,y,22.3},{11.83,y,34.5},1.1,iron);
   rod({-6.71,y,22.15},{-.76,y,26.07},1.68,steel);
   rod({9.03,y,32.63},{12.69,y,35.07},1.51,charcoal);
  }
  rod({-8.,i*9.42,19.76},{-8.,i*12.72,19.76},3.41,blue,10,2.86);
 }
 cyl(-13.7,0,22.54,1.39,6.,steel);
 slab(-13.58,0,26.,2.3,14.,5.21,silver,1.04);
 slab(-14.59,0,26.9,1.4,9.98,3.29,blue,.53);
 slab(-5,0,22.81,5.13,7.1,1.89,iron,.66);
 slab(-3.2,0,24.56,1.12,5.68,.47,neon);
}


// Tilting multiple rocket launcher. Battery details use the launcher's pivot frame.
template<class F>void tilt(double x,double z,double rad,F body){
 size_t k=tris.size();body();double c=cos(rad),s=sin(rad);
 auto tr=[&](V v){return V{x+v.x*c-v.z*s,v.y,z+v.x*s+v.z*c};};
 for(;k<tris.size();k++){
  auto& tri=tris[k];tri.a=tr(tri.a);tri.b=tr(tri.b);tri.c=tr(tri.c);
 }
}
// Six-wheel armored recovery truck. A short telescopic crane projects
// over the towing winch, leaving the crew cab and tool chests exposed.
void repairvan(){
 const C yellow=rgb(0xffc024),amber=rgb(0xff780c);
 slab(0,0,4.35,51.4,18.1,6.1,iron,.96,1.72);
 wheels({-18.1,-5.6,17.5},25.3,5.88,5.56);
 slab(0,0,10.45,52.1,25.3,3.4,blue,.84,1.65);
 cab(16.1,0,11.61,18.3,22,12.1,blue);
 headlights(25.61,8.78,14.3);
 slab(25.62,0,8.2,2.24,22.4,2.74,steel,.41,1.2);
 slab(26.6,0,9.04,.8,9.13,1.28,charcoal,.11);
 hatch(13.5,0,23.69,3.71,dark);
 slab(18.3,0,23.64,2.36,14.7,.82,rubber,.28);
 for(double i:{-1.,1.}){
  // Amber rotating beacons and recessed tool drawers.
  cyl(18.3,i*6,24.4,1.67,2.23,amber*1.26);
  cyl(18.3,i*6,26.6,1.33,.55,pale*1.3);
  slab(5.17,i*10.18,6.82,7.98,3.44,2.37,steel,.39);
  slab(-8.42,i*9.32,13.63,29.22,6.1,6.67,dark,.62);
  for(int j=0;j<3;j++){
   double x=1.16-9.52*j;
   slab(x,i*9.78,14,9,5.94,6.41,j==1?iron:blue,.45);
   slab(x,i*9.78,20.22,9.04,5.63,.44,j==1?silver:light,.17);
   slab(x,i*12.82,17.47,4.6,.32,1.14,silver,.1);
  }
  // Rear drop legs, lamps and lifting rams.
  cyl(-24.01,i*9.66,5.5,1.66,12.1,steel);
  cyl(-24.01,i*9.66,10.31,2.07,5.55,yellow);
  slab(-24.01,i*9.66,5.43,4.74,5.31,1.5,iron,.28);
  slab(-26.02,i*7.02,11.01,.92,3.1,2.1,hot);
  rod({-14.5,i*3.9,14.02},{-14.4,i*3.9,22.91},1.22,iron);
  rod({-14.4,i*3.9,22.91},{-14.2,i*2.38,27.1},.83,silver);
 }
 slab(-26.1,0,6.84,2.47,21.1,2.46,yellow,.37);
 for(int j=-2;j<=2;j++)rod({-27.42,4.*j-.7,7.13},{-27.42,4.*j+.7,8.91},.91,charcoal,5);
 rod({-21,-5,16.1},{-21,5,16.1},2.88,rubber,12);
 for(int j=-3;j<=3;j++)rod({-21,1.23*j,16.1},{-21,1.23*j+.9,16.1},3.13,steel,12);
 cyl(-2,0,13.65,7.5,2.12,charcoal);
 cyl(-2,0,15.74,6.57,1.23,steel);
 slab(-2,0,16.82,12.66,11.22,8.34,yellow,1.13,1.2);
 // Tilt around the trunnions, keeping the hoist cable vertical.
 tilt(-2,23.7,-.37,[&](){
  slab(-7,0,-3.18,20.27,7.36,6.36,yellow,.85);
  slab(-17,0,-3.45,2.04,7.91,6.94,charcoal,.58);
  slab(-23.72,0,-2.32,13.09,5.7,4.64,yellow,.36);
  slab(-23.72,0,2.26,12.05,2.8,.53,pale,.13);
  for(double i:{-1.,1.}){
   rod({-9.98,i*3.84,-1.82},{-7.58,i*3.84,2.01},1.09,iron,5);
   rod({-14.13,i*3.84,-1.82},{-11.73,i*3.84,2.01},1.09,iron,5);
  }
  rod({-30,-3.17,0},{-30,3.17,0},2.87,iron,12);
  rod({-30,-3.47,0},{-30,3.47,0},1.54,yellow,10);
 });
 rod({-2,-6.02,23.7},{-2,6.02,23.7},2.82,iron,12);
 rod({-2,-6.19,23.7},{-2,6.19,23.7},1.43,silver,10);
 cyl(-32.4,0,25,.54,9.51,charcoal);
 slab(-32.4,0,22.73,3.85,3.91,4.76,yellow,.71);
 rod({-32.4,0,23.16},{-32.4,0,20.1},.89,iron);
 rod({-32.4,0,20.1},{-30,0,19.38},.91,steel);
 rod({-30,0,19.38},{-29.1,0,21.75},.91,steel,8,.42);
}
void volley(){
 slab(0,0,4.23,63.2,20,7.28,iron,.87);
 wheels({-24.5,-11.8,8.,21.91},28.,6.22,6.);
 slab(0,0,12.,63.9,28.2,3.51,blue,.88,2.1);
 cab(21.3,0,11.94,20.68,25.,13.29,blue);
 hatch(19.,-5.42,25.,3.85,dark);
 louver(19.,5.,25.11,8.81,8.04,5,steel);
 headlights(31.74,10.97,14.6);
 slab(31.,0,7.92,4.,25.,2.2,steel,.41);
 for(double i:{-1.,1.}){
  cyl(8.27,10.48*i,14.1,1.36,10.6,steel);
  cyl(8.27,10.48*i,24.2,1.56,1.6,iron);
  cyl(24.72,10.36*i,24.89,1.14,1.77,gold);
  cyl(-29.5,i*13.,8.,1.72,10.,charcoal);
  cyl(-29.5,i*13.,10.,1.98,2.67,gold);
  rod({-5.,i*9.1,15.},{2.81,i*9.1,32.71},1.31,steel);
 }
 joint(1,-11);
 cyl(-11.,0,15.,12.12,3.18,iron);
 cyl(-11.,0,18.,10.56,1.48,steel);
 slab(-12.,0,17.9,16.,18.,8.,blue,2.,3.);
 tilt(-12,29.4,.415,[](){
  slab(0,0,-6.5,35.1,24.,12.96,blue,.87,1.1);
  slab(17.49,0,-6.03,1.,23.,12.1,iron,.36);
  slab(-17.49,0,-6.03,1.,23.,12.1,iron,.36);
  for(double i:{-1.,1.}){
   slab(i*12.83,0,-6.77,2.32,25.07,13.81,dark,.34);
   slab(i*12.83,0,6.73,2.37,23.74,.44,gold,.21);
   slab(0,i*11.78,-1.4,28.6,1.56,2.78,light,.28);
   for(int k=0;k<6;k++)for(int j=0;j<3;j++){
    double y=(k-2.5)*3.64,z=(j-1)*3.81;
    along(i*17.89,y,z,i*.65,1.73,steel,8);
    along(i*18.51,y,z,i*.18,1.41,black,8);
    if(i>0)along(i*18.64,y,z,i*.37,.78,hot*.91,8,.37);
   }
  }
  for(int n=0;n<4;n++)slab(0,(n-1.5)*5.16,6.32,20.31,1.21,.59,blue*.72,.22);
  slab(.2,0,6.86,5.1,22.89,.23,white);
  slab(.2,0,7.09,2.87,22.89,.22,blue);
 });
}
void torpedo(double x,double y,double z,double length){
 double r=length/13.;
 along(x,y,z,length*.91,r,silver,10);
 along(x+length*.87,y,z,length*.13,r,hot,10,.13);
 along(x+length*.69,y,z,length*.07,r*1.04,gold,10);
 along(x,y,z,length*.083,r*1.15,iron,10);
}
void heli(){
 // Short-arm coaxial gunship. Main rotor is animated by the scene renderer.
 hull({{-20,6,9,13,4},{-12,14.2,4.2,16},{0,15,3.4,17},{12,13.9,3,14},{24,10.,4,10.5},{28,5,5,8}},blue);
 hull({{-47,2.22,14.,16.84},{-38,3,12.1,16.34},{-14,5.33,8.5,14.72}},blue);
 plate({{-37,-11,14.51},{-32,-9,14.51},{-29,0,14.51},{-32,9,14.51},{-37,11,14.51}},1.46,dark);
 hull({{-47,1.41,9,25.88},{-42,1.51,10.89,25.13},{-36,1.41,12,16.02}},blue);
 slab(-44.56,0,25.18,4.11,2.1,1.1,white,.37);
 rod({-43,-2.31,17.42},{-43,2.31,17.42},1.33,iron);
 for(int i=0;i<3;i++){
  double t=PI*(i*2./3+.11);
  V p{-43.,2.79,17.42},q{cos(t),0,sin(t)};
  rod(p,p+q*6.87,.71,charcoal,5);
  rod(p+q*6.48,p+q*7.43,.71,gold,5);
 }
 hull({{4.,11.13,11.5,18.82,8.2},{9.,12.11,9.43,18.15,8.45},{17.,12.,8.2,14.72,8.61},{24.,9.7,7.01,10.9,7.81}},glass);
 for(double i:{-1.,1.}){
  rod({4.,i*4.1,18.9},{9.4,i*4.52,18.21},.54,light);
  rod({9.4,i*4.52,18.21},{17.,i*4.42,14.81},.41,neon);
  rod({17.,i*4.42,14.81},{24.,i*3.92,10.97},.41,light);
  rod({13.,i*6.01,9.01},{12.,i*4.92,17.13},.63,blue);
  rod({13.,i*4.43,16.92},{13.,0,16.92},.51,charcoal);
  along(-15.,i*4.66,17.78,16.,3.01,blue,10,3.21);
  along(-18.,i*4.66,17.77,5.36,2.52,steel);
  along(-18.29,i*4.66,17.77,.45,2.09,rubber);
  along(-1.1,i*4.66,17.77,2.48,3.16,iron,10,2.34);
  along(1.09,i*4.66,17.77,.62,2.21,black);
  plate({{-12,i*21,7.47},{-6,0,7.47},{5,0,7.47},{-6,i*21,7.47}},1.61,blue);
  along(-10.34,i*13.5,6.12,11.78,2.65,iron);
  along(.8,i*13.5,6.12,1.09,2.39,charcoal);
  for(int j=0;j<6;j++){
   double a=j*PI/3.;
   along(1.86,i*13.5+1.37*cos(a),6.12+1.37*sin(a),.3,.56,silver);
  }
  torpedo(-13.94,i*19.5,6.91,17.4);
  for(double u:{-10.,12.})rod({u,i*4.34,6.1},{u,i*6.91,1.08},.65,charcoal);
  rod({-14.,i*6.91,.54},{15.,i*6.91,.54},.77,rubber);
 }
 rod({9.4,0,18.21},{24.01,0,10.9},.46,charcoal);
 cyl(0,0,17.6,3.91,3.6,steel,10,2.69);
 cyl(0,0,20.81,1.02,5.34,charcoal);
 cyl(0,0,22.87,2.12,1.12,iron);
 cyl(0,0,25.41,2.41,1.28,steel);
 ball(20.,0,4.43,3,3,2.69,charcoal);
 along(20.78,0,4.1,9.92,.83,iron);
#ifdef TIDE_MODELS
 joint(4);
 for(int k=0;k<4;k++){
  double a=k*PI*.5;
  V d{cos(a),sin(a),0},s{-d.y,d.x,0},p{0,0,26.16};
  auto blade=[&](double lo,double hi,C paint){
   plate({p+d*lo-s*1.15,p+d*hi-s*1.6,p+d*hi+s*.82,p+d*lo+s*1.28},.47,paint);
  };
  blade(1.4,33.7,charcoal);blade(33.7,35.2,gold);blade(35.2,37.5,steel);
 }
 cyl(0,0,26.1,1.84,1.6,light);
#endif
}
void jet(){
 // Twin-fin swept wing strike aircraft.
 hull({{-32,9,3,10},{-9,14,2,14},{14,13.4,2.5,12},{25,9.,4,9.42},{39.,.81,6.28,6.74}},steel);
 hull({{-24,7,8,12},{9,10,7,14.2},{23.,7.,5,12},{36.,.59,6.,7.31}},silver);
 for(double i:{-1.,1.}){
  Path wing{{-25.,i*5.,6.1},{-31.,i*36.,6.1},{-25.,i*36.,6.1},{15.,i*5.,6.1}};
  plate(wing,1.76,blue);
  plate({{-29,i*34.,7.81},{-26,i*35.,7.81},{12,i*5.,7.81},{9,i*5.,7.81}},.63,silver);
  plate({{-23.,i*19.,7.88},{-20.,i*19.,7.88},{-24.,i*34.,7.88},{-27.,i*34.,7.88}},.43,dark);
  plate({{-29,i*31.,8.03},{-23.,i*31.,8.03},{-20,i*28.,8.03},{-28.,i*28.,8.03}},.57,white);
  torpedo(-30.6,i*36.,7.,14.99);
  torpedo(-24.,i*22.,5.57,19.9);
  torpedo(-18.,i*16.,5.32,21.);
  plate({{-37.,i*19.,8.15},{-31.5,i*19.,8.15},{-17.,i*9.,8.15},{-32.,i*7.8,8.15}},1.24,steel);
  hull({{-31.,7.,3.4,12,5.,i*7.5},{-15.,8.,3.,13.67,6.,i*7.5},{6.,8.,3.3,10.42,6.,i*6.5},{10.,5.,4.9,8.12,4.,i*5.8}},dark);
  along(-30.,i*7.3,8.,25.,4.22,blue);
  along(-33.8,i*7.3,8.,8.3,3.7,iron,12,4.33);
  along(-35.4,i*7.3,8.,2.,3.12,charcoal,12,3.74);
  along(-35.8,i*7.3,8.,.62,2.43,hot);
  along(-36.,i*7.3,8.,.4,1.57,pale);
  along(-7.,i*7.3,8.,3.5,4.36,steel);
  along(-3.72,i*7.3,8.,2.1,4.18,charcoal,10,3.1);
  along(-1.76,i*7.3,8.,.47,3.,black);
  hull({{-36.,1.03,19.,22.,1.,i*10.},{-30.,1.34,10.,22.,1.,i*9.35},{-16.,1.19,9,11.,1.,i*7.3}},blue);
  slab(-32.,i*9.81,21.,7.,1.36,1.02,white);
 }
 hull({{4.,7.93,12.1,14.1},{10.,8.,11.6,17.16,6.3},{17.,7.16,10.6,16.1,5.9},{24.4,4.5,9.1,11.21}},glass);
 rod({10.,-2.25,17.07},{17.,-2.36,16.12},.41,neon);
 rod({14.,-3.36,16.79},{14.,3.36,16.79},.51,iron);
 along(31.5,0,6.86,7.58,2.48,charcoal,10,.3);
}


void fighter(){
 // Compact interceptor. A single hot nozzle, raked twin fins and canards
 // distinguish the dart silhouette from the wide twin-engine bomber.
 hull({{-26.,7.8,3.9,10.7,4.2},{-16.,12.,2.,12.5,7.5},{-3.,13.,1.8,12.8,6.8},
       {9.,10.,3.4,12.3,6.7},{19.,7.9,4.3,11.7,4.6},{27.,5.8,5.5,9.6,3.5},{34.,.5,7.,7.5,.3}},blue);
 hull({{-22.,6.,9.,12.,3.1},{-10.,7.1,9.,14.4,3.7},{4.,6.6,10.,14.3,3.7},{15.,6.,9.,12.,3.7}},dark);
 along(25.4,0,7.41,9.64,3.19,charcoal,12,.28);
 along(33.72,0,7.41,3.19,.49,steel,6,.13);
 along(-25.,0,7.5,10.,4.87,steel,12,5.2);
 along(-28.3,0,7.5,4.,4.51,iron,12,5.1);
 along(-29.7,0,7.5,1.81,3.64,charcoal,12,4.59);
 along(-30.3,0,7.5,1.3,3.05,hot*1.34,12);
 along(-31.8,0,7.5,1.6,1.71,pale*1.52,12,2.38);
 for(double i:{-1.,1.}){
  // Cranked leading edge with high-contrast swept identification chevrons.
  plate({{-20,i*4,6.8},{-14,i*25,6.8},{-8,i*25,6.8},{9,i*8,6.8},{15,i*4,6.8}},1.16,blue);
  plate({{-17.8,i*6,7.98},{-13.7,i*24,7.98},{-11.36,i*24,7.98},{-12,i*8,7.98}},.16,dark);
  plate({{-11.4,i*25,7.98},{-8.7,i*25,7.98},{10.,i*6.3,7.98},{4.9,i*7,7.98}},.22,white);
  plate({{-15.3,i*20,7.98},{-14.2,i*24,7.98},{-9,i*24,7.98},{-5,i*20,7.98}},.41,silver);
  plate({{-13,i*11,7.98},{-11.61,i*15,7.98},{-4.9,i*15,7.98},{-.95,i*11,7.98}},.25,light);
  // Slender wingtip interceptors.
  along(-16.8,i*24.5,7.35,13.8,1.16,white);
  along(-17.3,i*24.5,7.35,1.72,1.24,charcoal);
  along(-4.85,i*24.5,7.35,1.18,1.2,gold);
  along(-3.1,i*24.5,7.35,3.65,1.12,hot,8,.21);
  plate({{3.,i*13.8,8.1},{6.3,i*13.8,8.1},{16.5,i*4,8.1},{8.,i*4,8.1}},1.05,white);
  plate({{3.35,i*13.6,9.16},{6.18,i*13.6,9.16},{13.63,i*6.6,9.16},{7.1,i*6.6,9.16}},.18,blue);
  hull({{-23.,3.9,5.5,10.5,2.8,i*4.26},{-13.,5.9,4.6,11.5,4.,i*5.75},
        {0.,5.1,3.6,11.2,4.25,i*6.37},{8.,3.85,4.1,9.3,3.2,i*6.19}},silver);
  slab(8.1,i*6.18,4.33,.64,3.38,4.38,black,.19);
  // Each outward-canted stabilizer is a tapered solid, including the cap.
  Path root{{-25.,i*4.4,8.5},{-25.,i*6.42,8.5},{-8.,i*7.4,8.6},{-8.,i*5.1,8.6}};
  auto fin=[&](double z){
   double y=i*(5.5+z*5.8),w=.97-z*.61,a=-25.-5.2*z,b=-8.-16.1*z;
   return Path{{a,y-w,8.55+z*11.6},{a,y+w,8.55+z*11.6},{b,y+w,8.55+z*11.6},{b,y-w,8.55+z*11.6}};
  };
  band(root,fin(.68),blue);
  band(fin(.68),fin(.86),white);
  band(fin(.86),fin(1.),dark);
  fan(fin(1.),light);
 }
 // Gold-coated bubble canopy and glare shield.
 hull({{-.5,5.8,11.,14.36},{8.,8.2,11.2,15.6},{15.,7.42,11.,14.63},{22.,4.12,10.1,11.91}},charcoal);
 ball(10.6,0,13.24,8.65,3.61,4.36,rgb(0xb66912),12,8);
 hull({{3.6,3.16,14.2,16.24},{8.1,4.7,14.5,17.88,3.31},{13.6,4.,14.1,17.16,3.2},{19.4,1.7,12.1,13.9}},gold);
 rod({8.1,-1.51,17.9},{13.6,-1.45,17.2},.46,pale*1.39);
}

// Coastal task force
void shipBody(double n,double b,double h,C deck){
 auto outline=[&](double w,double z){
 return Path{{-n,-w*.72,z},{-n+.12*n,-w*.93,z},{-.63*n,-w,z},{.46*n,-w,z},{.78*n,-w*.71,z},{n,-w*.063,z},{n,w*.063,z},{.78*n,w*.71,z},{.46*n,w,z},{-.63*n,w,z},{-n+.12*n,w*.93,z},{-n,w*.72,z}};
 };
 auto a=outline(b*.83,.04),a1=outline(b*.88,h*.22),a2=outline(b*.94,h*.65),a3=outline(b,h),a4=outline(b-.79,h+.39);
 band(a,a1,iron);band(a1,a2,blue*.86);band(a2,a3,blue);band(a3,a4,silver);fan(a4,deck);
 for(double i:{-1.,1.}){
  for(int n1=-6;n1<5;n1++){
   double x=n1*.099*n;
   slab(x,(b-.48)*i,h*.47,1.81,1.22,h*.31,charcoal,.12);
  }
  rod({-.6*n,(b-.4)*i,h+.94},{.4*n,(b-.4)*i,h+.94},.28,white,5);
  for(int n1=-5;n1<=3;n1++)cyl(n1*n*.114,(b-.41)*i,h+.16,.37,1.2,steel);
  rod({.45*n,i*b,h*.78},{.62*n,i*b*.85,h*.78},1.03,white,5);
  rod({.46*n,i*b,h+.68},{.78*n,i*b*.71,h+.68},.28,silver);
  rod({.78*n,i*b*.71,h+.68},{n,i*b*.063,h+.68},.28,silver);
 }
 cyl(n*.86,0,h+.34,1.47,1.72,iron);
}
void deckGun(double x,double y,double z,double r,int dir,bool twin){
 joint(dir>0?1:2,x,y);
 cyl(x,y,z,r,1.92,iron,12,r*.92);
 slab(x,y,z+1.45,r*1.87,r*1.94,r*1.26,blue,r*.41,r*.34);
 slab(x-r*.24,y,z+1.28+r*1.26,r*.63,r*.71,.74,steel,.21);
 for(int k=0;k<(twin?2:1);k++){
  double u=y+(twin?(k-.5)*r*.59:0);
  rod({x+dir*r*.54,u,z+r*.75},{x+dir*r*2.97,u,z+r*1.21},r*.2,iron,8,r*.12);
  rod({x+dir*r*.54,u,z+r*.75},{x+dir*r*1.43,u,z+r*.92},r*.23,silver,8,r*.19);
  rod({x+dir*r*2.66,u,z+r*1.16},{x+dir*r*3.09,u,z+r*1.24},r*.16,charcoal,8);
 }
 joint(0);
}
void bridge(double x,double z,double w){
 slab(x,0,z,13,w,4.2,steel,1.26,2.19);
 slab(x+.9,0,z+3.16,14.1,w+2.,2.68,blue,.47,2.41);
 slab(x+1.5,0,z+5.39,11.8,w-1.44,3.41,glass,.38,2.3);
 for(int k=-2;k<=2;k++)slab(x+7.46,k*w*.124,z+5.84,.54,.58,2.85,silver);
 slab(x+1.34,0,z+8.56,13.8,w+.85,1.45,silver,.41,2.69);
 for(double i:{-1.,1.}){
  slab(x-2.2,i*(w/2-.76),z+5.48,1.54,.58,3.16,silver);
  cyl(x+3.89,i*w*.344,z+9.85,.76,1.04,i>0?neon:hot);
 }
}
void mast(double x,double z,double height){
 for(double i:{-1.,1.})rod({x,i*3.72,z},{x-2,0,z+height},.61,steel);
 cyl(x,0,z,1.42,height*.87,iron,8,.61);
 slab(x-.32,0,z+height*.54,2.11,14,.74,steel);
 slab(x-.5,0,z+height*.84,1.2,9.61,.92,silver);
 cyl(x-1.34,0,z+height-3.7,.38,6.95,iron);
 ball(x-1.34,0,z+height+3.24,.78,.78,.73,hot,6,4);
}
// Broad-beamed repair tender. A folding marine crane clears the stern
// workshop, with tire fenders on both sides for coming alongside a ship.
void tender(){
 const C yellow=rgb(0xffbf0d),amber=rgb(0xff7605);
 shipBody(41.,14.7,7.,steel);
 slab(14,0,7.33,23,21.8,6.34,blue,.86,2.22);
 slab(14,0,13.5,24,23,1.1,light,.3,2.2);
 bridge(14,14.4,18.6);
 hatch(16.4,0,24.4,3.46,blue);
 antenna(10,3.4,24.4,7.6);
 hatch(29,0,7.36,4.2,dark);
 // Non-slip aft deck, striped sill, paired tool lockers and tow bollards.
 slab(-22,0,7.34,36,18,.4,iron);
 slab(-39,0,7.7,2.18,18,.45,yellow);
 for(int j=-2;j<=2;j++)rod({-39.9,3.5*j-.68,8.18},{-38.13,3.5*j+.68,8.18},.76,charcoal,5);
 for(double i:{-1.,1.}){
  for(double x:{-25.,-12.,1.,14.}){
   rod({x,i*14,4.5},{x,i*16,4.5},3.36,rubber,12);
   rod({x,i*16,4.5},{x,i*16.31,4.5},1.62,iron,8);
  }
  cyl(-34,i*9.6,7.38,1.53,2.63,iron);
  cyl(-34,i*9.6,9.94,1.86,.64,silver);
  for(double x:{-23.,-14.3,-5.6}){
   slab(x,i*10.3,7.4,8,5.4,4.72,blue,.51);
   slab(x,i*10.3,11.92,8,5.4,.63,light,.21);
   slab(x,i*13,10.6,3.83,.44,.82,silver);
  }
  cyl(4.51,i*7.1,14.46,2.38,8.32,dark);
  cyl(4.51,i*7.1,21.23,2.45,1.61,white);
  cyl(4.51,i*7.1,22.73,2.16,1.73,charcoal);
  starLamp(10,i*6.2,25.4,amber,1.4);
  for(int j=0;j<4;j++)slab(9.67+3.07*j,i*10.9,10.2,1.87,.47,1.91,glass,.18);
 }
 cyl(-9,0,7.68,7.1,3.35,dark,12);
 cyl(-9,0,10.96,6.26,1.64,silver,12);
 slab(-9,0,12.6,11.84,10.1,6.47,yellow,.87,1.07);
 // Hydraulic rams and articulated boom, with suspended block and hook.
 tilt(-9,17,1.27,[&](){slab(9,0,-3.3,20,7.1,6.6,yellow,.83);});
 for(double i:{-1.,1.}){
  rod({-13,i*3.76,16},{-11,i*3.76,24},1.22,iron);
  rod({-11,i*3.76,24},{-8.22,i*3.76,33},.89,silver);
 }
 tilt(-3.65,34.2,.19,[&](){
  slab(-10,0,-2.97,22,6.9,5.94,yellow,.62);
  slab(-20,0,-3.27,2.22,7.3,6.54,charcoal,.41);
  slab(-25.3,0,-2.1,10.4,5.42,4.2,yellow,.46);
  for(double i:{-1.,1.})for(int j=0;j<3;j++){
   double x=-15+j*3.85;
   rod({x,i*3.45,-1.91},{x+2.4,i*3.45,1.91},.89,iron,5);
  }
 });
 rod({-3.65,-4.26,34.2},{-3.65,4.26,34.2},3.27,iron,12);
 rod({-3.65,-4.47,34.2},{-3.65,4.47,34.2},1.79,silver,10);
 rod({-33,-3.1,28.54},{-33,3.1,28.54},2.61,iron,10);
 for(double i:{-1.,1.})cyl(-33,i*1.28,18.3,.56,10.21,charcoal);
 slab(-33,0,16.1,4.05,4.62,4.43,yellow,.7);
 rod({-33,0,16.4},{-33,0,13.25},.93,iron);
 rod({-33,0,13.25},{-30.61,0,12.56},.97,steel);
 rod({-30.61,0,12.56},{-29.47,0,14.97},.97,steel,7,.44);
}
void boat(){
 shipBody(41.,10.36,5.7,iron);
 for(double i:{-1.,1.}){
  along(-34.,i*9.43,6.96,19.41,1.61,steel);
  along(-33.,i*9.43,6.96,1.54,1.73,gold);
  along(-16.,i*9.43,6.96,1.68,1.65,iron);
  for(int k=0;k<3;k++)starLamp(-25.64+k*3.78,i*7.66,9.41,pale,.55);
 }
 slab(-5.1,0,5.92,28.14,15.67,4.36,blue,1.41,2.21);
 bridge(1.64,10.,13.81);
 mast(-7.7,13.,13.);
 slab(-11.,0,9.28,5.45,11.69,6.8,silver,.93);
 louver(-11.21,0,16.,3.98,9.71,3,charcoal);
 deckGun(22.1,0,5.98,4.61,1,false);
 slab(-28.81,0,6.,16.41,14.81,4.51,blue,1.1);
 for(double i:{-1.,1.}){
  along(-35.42,i*4.16,11.1,17.11,2.08,silver);
  along(-28.81,i*4.16,11.1,2.69,2.17,blue);
  along(-19.22,i*4.16,11.1,2.,2.13,hot,10,.42);
 }
}
void warship(bool big){
 double n=big?62.2:51.,w=big?15.62:12.2,h=big?9.1:7.7;
 shipBody(n,w,h,steel*.91);
 slab(-2.,0,h+.38,big?70.:52.,w*1.58,5.1,steel,1.16,3.47);
 slab(-2.,0,h+3.2,big?68.:50.,w*1.62,2.84,blue,.66,2.21);
 double z=h+5.91;
 deckGun(n*.64,0,h+.32,big?7.:5.46,1,big);
 deckGun(-n*.731,0,h+.32,big?5.5:4.09,-1,big);
 if(big){
  deckGun(24.3,0,z,5.29,1,true);
  slab(-20.,0,z,19.18,18.71,4.43,iron,1.);
  for(int k=0;k<3;k++)for(int j=-1;j<=1;j++){
   slab(-26+k*5.91,j*5.75,z+4.18,4.84,4.65,.86,j==0?dark:silver,.41);
   slab(-26+k*5.91,j*5.75,z+4.74,2.74,2.73,.58,charcoal,.31);
  }
  for(double i:{1.,-1.}) {
   hull({{-15.6,6.1,z,z+5.9,5.2,i*11.83},{-11.3,6.94,z,z+5.8,5.9,i*11.83},{-9.3,6.95,z,z+4.67,4.33,i*11.83}},blue);
   cyl(-12.81,i*11.83,z+5.7,2.01,.93,silver);
  }
 }else{
  for(double i:{-1.,1.}){
   slab(-16.,i*5.27,z,14.24,9.36,4.28,dark,.65);
   for(int k=0;k<2;k++){
    auto u=i*(3.1+4.61*k);
    rod({-22.,u,z+4.31},{-9.,u,z+8.42},1.98,silver);
    rod({-10.,u,z+8.13},{-7.76,u,z+8.84},1.79,hot,8,.41);
    rod({-18.,u,z+5.57},{-15.,u,z+6.52},2.19,blue);
   }
  }
 }
 for(double i:{-1.,1.}){
  for(int k=0;k<4;k++){
   double x=7.8-k*4.28;
   cyl(x,i*w*.875,h+.47,1.54,3.42,k==0?gold:silver);
  }
  rod({-n*.97,i*5.3,h+.47},{-n*.97,i*5.3,h+5.27},.33,iron);
 }
 slab(5.,0,z,23.,w*1.21,big?7.3:5.9,blue,1.64,2.37);
 bridge(big?9.71:11.91,z+(big?7.2:5.64),w*1.22);
 mast(big?3.5:6.,z+13.,big?18.4:13.6);
 cyl(big?13.73:14.99,0,z+(big?16.43:15.41),2.7,1.34,charcoal);
 ball(big?13.73:14.99,0,z+(big?19.37:18.),3.44,3.44,3.32,white);
 for(double i:{-1.,1.}){
  double y=4.31*i;
  rod({-2.,y,z+3.1},{-5.,y,z+(big?16.:12.)},3.74,steel);
  rod({-4.3,y,z+(big?13.6:10.31)},{-5.2,y,z+(big?17.:14.)},3.81,charcoal);
  cyl(-5.13,y,z+(big?16.63:13.51),2.88,.72,black);
 }
}


// Light infantry rig. Key poses share the hip and shoulder joints.
void soldier(int role,int step){
 bool eng=role==2,rocket=role==1,medic=role==3;
 const C green=rgb(0x12ce82),mint=rgb(0xf2fff6);
 C cloth=eng?steel:dark,skin=rgb(0xd39669);
 double hop=step?.63:0,hip=11.38+hop;
 for(double i:{-1.,1.}){
  joint(i>0?5:6);
  double stride=step?step*i*4.95:-i*1.75,up=step&&stride<0?1.36:.0;
  V a{0,i*1.64,hip},b{stride*.46+1.11,i*2.39,hip-4.7},c{stride,i*2.42,2.67+up};
  rod(a,b,1.82,cloth,8,1.44);rod(b,c,1.37,cloth,8,1.18);
  ball(b.x+.9,b.y,b.z,1.19,1.44,1.37,iron,7,5);
  rod(c,c+(b-c)*.61,1.42,charcoal,8,1.51);
  slab(stride+.63,i*2.4,up+.05,4.34,2.88,2.41,rubber,.78,.61);
  slab(stride+.68,i*2.4,up+.05,4.55,2.89,.58,iron,.19);
 }
 joint(0);
 double z=hip+1.16;
 cyl(0,0,hip-1.74,3.12,2.42,cloth);
 cyl(0,0,hip+.08,3.44,1.31,charcoal);
 slab(3.,0,hip+.33,.69,1.77,1.11,gold,.21);
 slab(.1,0,z,5.72,7.65,8.19,blue,1.1,1.32);
 slab(2.59,0,z+1.,2.26,6.27,6.13,blue,.73,1.03);
 for(double i:{-1.,1.}){
  rod({3.21,i*2.06,z+1.1},{3.31,i*2.3,z+7.38},.42,eng?gold:iron);
  slab(2.18,i*3.24,z+1.4,2.06,1.38,2.24,iron,.33);
  slab(-1.27,i*3.32,z-.8,2.69,1.41,2.24,eng?brown:dark,.32);
 }
 if(medic){
  // A high external trauma pack; the rear panel stays visible when heading north.
  slab(-4.59,0,z+.12,4.76,8.43,9.44,charcoal,.72);
  slab(-5.12,0,z+.63,4.94,8.14,8.91,green,.87);
  slab(-7.63,0,z+2.06,.28,2.19,5.99,mint*1.42);
  slab(-7.64,0,z+4.0,.28,6.06,2.14,mint*1.42);
  slab(-4.91,0,z+9.44,2.43,5.62,.47,mint,.21);
  // The front pouch identifies a medic when both pack emblems are edge-on.
  slab(3.84,0,z+1.49,1.24,5.79,5.44,green,.31);
  slab(4.49,0,z+2.01,.19,1.58,4.44,mint*1.58);
  slab(4.50,0,z+3.46,.19,4.43,1.53,mint*1.58);
 }else{
  slab(-3.67,0,z+1.16,2.94,6.12,6.49,eng?gold:iron,.76);
  slab(-5.,0,z+2.14,.96,5.46,2.76,eng?iron:blue,.31);
 }
 if(rocket)for(double i:{-1.,1.}){
  cyl(-4.18,i*1.73,z,.88,9.8,steel);
  cyl(-4.18,i*1.73,z+7.43,1.16,1.8,gold);
 }
 cyl(.6,0,z+7.49,1.82,2.24,charcoal);
 double head=z+10.78;
 ball(.91,0,head,2.78,2.7,3.12,skin);
 // Ear defenders, recessed visor, hardhat, rim, and a coloured rank band.
 C hat=medic?mint*1.18:eng?gold:blue;
 for(double i:{-1.,1.})ball(.77,i*2.56,head+.09,1.33,.81,1.54,iron,7,6);
 ball(.77,0,head+1.44,3.51,3.44,2.74,hat);
 cyl(.82,0,head+1.04,3.58,.81,hat,12,3.51);
 slab(3.24,0,head+.76,3.11,5.76,.71,hat,.2,1.21);
 if(eng)slab(.99,0,head+3.37,5.,.87,1.08,gold,.4);
 if(medic){
  cyl(.82,0,head+.91,3.69,.94,green,12,3.59);
  cyl(.82,0,head+1.85,3.64,.98,hat,12,3.18);
  along(3.81,0,head+1.88,1.06,1.17,iron);
  along(4.82,0,head+1.88,.18,.84,neon);
 }
 slab(3.35,0,head-.54,1.12,4.88,1.81,charcoal,.27);
 slab(3.94,0,head-.27,.28,3.71,.69,neon,.16);
 auto arm=[&](double i,V elbow,V hand){
  V joint{.2,i*4,z+6.82};
  rod(joint,elbow,1.71,blue,8,1.27);rod(elbow,hand,1.42,dark,8,1.13);
  ball(joint.x,joint.y,joint.z,2.02,1.86,1.91,blue,8,5);
  ball(hand.x,hand.y,hand.z,1.25,1.27,1.31,iron);
  rod(joint+(elbow-joint)*.37,joint+(elbow-joint)*.52,1.69,eng?gold:light);
 };
 if(medic){
  // The case and scanner swing with the hands, opposite the leading foot.
  double swing=step*1.66,x=1.44-swing;
  arm(1,{-.1-swing*.68,5.53,z+3.26},{x,6.53,z+.44});
  slab(x,6.53,z-.78,4.16,1.18,1.55,steel,.31);
  slab(x,6.53,z-8.31,10.22,4.26,7.66,charcoal,.69);
  slab(x,6.53,z-7.95,9.76,4.64,7.16,green,.59);
  slab(x,8.91,z-7.18,2.02,.28,5.66,mint*1.67);
  slab(x,8.92,z-5.41,5.89,.28,2.14,mint*1.67);
  for(double i:{-1.,1.})slab(x+i*3.58,6.53,z-1.64,.83,4.1,1.33,silver,.28);
  double f=6.51+swing;
  arm(-1,{1.26+swing*.63,-5.53,z+2.93},{f,-3.84,z+4.03});
  slab(f,-3.41,z+4.46,5.23,4.53,1.66,charcoal,.43);
  slab(f,-3.41,z+6.1,4.19,3.63,.21,neon);
  slab(f,-3.41,z+6.27,2.48,2.,.09,green);
 }else if(eng){
  double e=step*2.11;
  arm(-1,{e*.46,-4.7,z+2.76},{e*1.21,-5.03,z-.63});
  slab(e*1.21,-5.,z-5.36,7.13,2.74,4.53,brown,.45);
  slab(e*1.21,-5.,z-4.55,7.32,2.86,2.56,gold,.37);
  slab(e*1.21,-5.,z-4.41,1.47,2.87,2.61,iron,.33);
  arm(1,{1.31-e,4.69,z+1.93},{5.81-e,4.12,z+3.96});
  rod({3.71-e,4.18,z+1.94},{8.3-e,4.18,z+8.12},.68,silver);
  for(double i:{-1.,1.})rod({8.3-e,4.18,z+8.12},{9.4+i*1.52-e,4.21,z+9.86-i*.75},.94,silver);
 }else if(rocket){
  arm(-1,{4.29,-4.23,z+3.6},{7.49,2.87,z+8.11});
  arm(1,{1.31,5.24,z+2.98},{4.18,4.54,z+5.76});
  along(-7.35,4.67,z+9.48,18.44,2.32,iron);
  along(-8.71,4.67,z+9.48,4.22,2.82,charcoal,10,2.45);
  along(-9.25,4.67,z+9.48,1.16,2.68,steel);
  along(1.29,4.67,z+9.48,4.76,2.44,blue);
  along(7.96,4.67,z+9.48,3.31,2.59,charcoal);
  along(10.21,4.67,z+9.48,1.21,2.72,gold);
  along(11.39,4.67,z+9.48,.46,2.09,black);
  along(11.71,4.67,z+9.48,1.89,1.54,hot,8,.46);
  slab(4.53,4.66,z+5.39,1.34,1.35,3.41,charcoal);
 }else{
  arm(-1,{3.18,-4.12,z+3.63},{8.71,1.25,z+5.78});
  arm(1,{-.19,5.32,z+2.91},{4.91,3.08,z+5.54});
  rod({.2,4.21,z+6.49},{15.46,.15,z+7.13},.77,charcoal);
  rod({3.88,3.22,z+6.7},{11.64,1.05,z+6.97},1.11,iron);
  rod({13.99,.56,z+7.07},{16.51,-.21,z+7.22},.83,black);
  rod({7.06,2.31,z+6.62},{7.51,2.27,z+3.9},.89,charcoal);
  along(4.21,2.31,z+8.12,4.,.47,steel);
 }
}

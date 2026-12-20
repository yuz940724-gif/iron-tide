// Original architectural miniatures and orthographic renderer for Tide.
// Build the atlas with python3 tools/structures.py. Geometry is in footprint units.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <string>
#include <vector>
#include <utility>
using namespace std;
using C = unsigned int;
constexpr C black=0x151c25, coal=0x29323a, steel=0x515d64, bluegray=0x697981, pewter=0x808b89,
 silver=0xafbcb9, cream=0xe0e0c9, enamel=0xccccaf, cement=0x999b8e, nut=0x3e3932,
 brown=0x755337, ochre=0xca8130, amber=0xffb225, hazard=0xfcd452, red=0xd04428,
 scarlet=0xff4932, teal=0x196a7f, glass=0x5ccedf, lite=0x1000000,
 wash=0x8deffd + lite, flash=0xffe699 + lite, beacon=0xff422e + lite;
C team,hi,shade,bright;
constexpr float pi=3.14159265f;
struct V {
 float x,y,z;
 V(float x=0,float y=0,float z=0):x(x),y(y),z(z){}
 V operator+(V b) const{return {x+b.x,y+b.y,z+b.z};}
 V operator-(V b) const{return {x-b.x,y-b.y,z-b.z};}
 V operator*(float b)const{return {x*b,y*b,z*b};}
 float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
 V cross(V b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
 V unit()const{return *this*(1.f/sqrtf(max(1e-10f,dot(*this))));}
};
V Z={0,0,1},camera=V(1,1,.81649658).unit(),sun=V(-.94,.16,1.14).unit(),key=V(-.65,.55,1).unit();
constexpr int ss=4,W=ss*376,H=ss*320,OX=166*ss, OY=ss*211, SX=ss*260,SY=ss*192;
constexpr float lx=.94/1.14,ly=-.16/1.14;
struct Pixel{float z=-1e5,l=0; C c=0;};
vector<Pixel> buff(W*H);
vector<float> shadows(SX*SY);
vector<unsigned char> rgba(W*H*4);
V proj(V v){return {OX+(v.x-v.y)*ss,OY+(v.x*.5f+v.y*.5f-v.z*1.22474487f)*ss,v.dot(camera)};}
V sunproj(V v){return {ss*(91+v.x+v.z*lx),ss*(105+v.y+v.z*ly),v.z};}
V unproj(int x,int y,float d){
 float a=(x-OX)*(.5f/ss), b=(y-OY)*(.25f/ss);
 return V(a+b,-a+b,-2*1.22474487f*b)+camera*d;
}
template<bool shadePass>
void raster(V a,V b,V c,float l,C base){
 constexpr int width=shadePass?SX:W, height=shadePass?SY:H;
 int x1=max(0,(int)ceilf(min({a.x,b.x,c.x}))),x2=min(width-1,(int)floorf(max({a.x,b.x,c.x})));
 int y1=max(0,(int)ceilf(min({a.y,b.y,c.y}))),y2=min(height-1,(int)floorf(max({a.y,b.y,c.y})));
 b=b-a;c=c-a;float det=b.x*c.y-b.y*c.x;if(fabsf(det)<.0001f)return;
 float ux=c.y/det,uy=-c.x/det,vx=-b.y/det,vy=b.x/det;
 for(int y=y1;y<=y2;y++){
  float u=ux*(x1-a.x)+uy*(y-a.y),v=vx*(x1-a.x)+vy*(y-a.y);
  for(int x=x1;x<=x2;x++,u+=ux,v+=vx)if(min(u,v)>=-1.e-4f && u+v<=1.0001f){
   float d=a.z+b.z*u+c.z*v;
   int i=x+y*width;
   if constexpr(shadePass)shadows[i]=max(shadows[i],d);
   else if(d+.0005f>=buff[i].z)buff[i]={d,l,base};
  }
 }
}
#ifndef TIDE_MODELS
void joint(int,float=0,float=0) {}
#endif
void tri(V a,V b,V c,C base){
#ifdef TIDE_MODELS
 modelFace(a,b,c,base);
 return;
#endif
 V n=(b-a).cross(c-a).unit();if(n.dot(camera)<0)n=n*-1;
 float direct=max(0.f,n.dot(key));
 float light=.575f+.19f*n.z+direct*.50f+.28f*powf(max(0.f,n.dot((sun+camera).unit())),18.f);
 raster<false>(proj(a),proj(b),proj(c),light,base);
 raster<true>(sunproj(a),sunproj(b),sunproj(c),0,0);
}
void q(V a,V b,V c,V d,C col){tri(a,b,c,col);tri(a,c,d,col);}
void join(const vector<V>& a,const vector<V>& b,C col){
 for(size_t i=0,j=a.size()-1;i<a.size();j=i++)q(a[j],a[i],b[i],b[j],col);
}
void cap(const vector<V>& ring,C c){for(size_t i=2;i<ring.size();i++)tri(ring[0],ring[i-1],ring[i],c);}
vector<V> corners(float x,float y,float z,float w,float d,float cham){
 float a=w*.5,b=d*.5,l=min({cham,a*.94f,b*.94f});
 vector<V> out={{-a+l,-b,z},{a-l,-b,z},{a,-b+l,z},{a,b-l,z},{a-l,b,z},{-a+l,b,z},{-a,b-l,z},{-a,-b+l,z}};
 for(V& p:out)p=p+V(x,y,0);return out;
}
void box(float x,float y,float z,float w,float d,float h,C col,float cham=0,float bevel=-1){
 if(w<=0||h<=0||d<=0)return;
 float r=min({bevel<0?.48f:bevel,h*.42f,w*.21f,d*.21f});
 auto a=corners(x,y,z,w,d,cham),b=corners(x,y,z+h-r,w,d,cham),t=corners(x,y,z+h,w-2*r,d-2*r,cham);
 join(a,b,col);if(r>0)join(b,t,col);cap(t,col);
}
void arch(float x,float y,float z,float w,float d,float h,float t,C col,float cham=0){
 auto a=corners(x,y,z,w,d,cham),b=corners(x,y,z+h,w-2*t,d-2*t,cham);
 join(a,b,col);cap(b,col);
}
vector<V> rim(V a,V u,V v,float r,int n){
 vector<V> b;
 for(int i=0;i<n;i++){float t=(i+.5f)*2*pi/n;b.push_back(a+(u*cosf(t)+v*sinf(t))*r);}
 return b;
}
void tube(V a,V b,float ra,float rb,C col,int n=14){
 V axis=(b-a).unit(),u=axis.cross(fabsf(axis.z)<.9f?Z:V(1,0,0)).unit(),v=axis.cross(u);
 auto m=rim(a,u,v,ra,n),k=rim(b,u,v,rb,n);join(m,k,col);cap(m,col);cap(k,col);
}
void pipe(V a,V b,float r,C c,int n=9){tube(a,b,r,r,c,n);}
void cyl(float x,float y,float z,float r,float h,C c,float r2=-1,int n=22){tube({x,y,z},{x,y,z+h},r,r2<0?r:r2,c,n);}
void globe(float x,float y,float z,float r,float h,C c,bool dome=false){
 for(int i=dome?0:-7;i<7;i++){
  float a=i*pi/14,b=(i+1)*pi/14;
  cyl(x,y,z+h*sinf(a),r*cosf(a),h*(sinf(b)-sinf(a)),c,max(.001f,r*cosf(b)),28);
 }
}
void bend(initializer_list<V> pts,float r,C c){
 auto a=pts.begin();
 for(auto b=a+1;b!=pts.end();b++,a++){pipe(*a,*b,r,c,12);if(b+1!=pts.end())globe(b->x,b->y,b->z,r,r,c);}
}
float shadow(V p,int blur){
 V st=sunproj(p);int x=roundf(st.x),y=roundf(st.y);
 if(x<blur||y<blur||x>=SX-blur||y>=SY-blur)return 0;
 float sum=0;for(int j=-blur;j<=blur;j+=blur)for(int i=-blur;i<=blur;i+=blur)sum+=shadows[(y+j)*SX+x+i] > p.z+(blur==1?.52f:.08f);
 return sum/9;
}
float noise(int x,int y){
 uint32_t i=x*17572923u+y*110965839u;i^=i>>15;i*=0x7feb352du;i^=i>>16;return (i&0xffff)/65535.f-.5f;
}
void save(const string& base){
 // Screen-space ambient occlusion, fine grain, cross-light bevel accents and projected soft ground shadow.
 fill(rgba.begin(),rgba.end(),0);
 int minx=W,miny=H,maxx=0,maxy=0;
 for(int y=35;y<H-35;y++)for(int x=35;x<W-35;x++){
  int i=y*W+x;auto [d,l,c]=buff[i];
  auto* out=&rgba[4*i];
  if(!c){
   float a=(x-OX)*(.5f/ss), b=(y-OY)*(1.f/ss);
   if(fabs(a+b)>117||fabs(b-a)>75)continue;
   V p(a+b,b-a,0);
   float s=shadow(p,3)*.67f+shadow(p,6)*.33f; if(!s)continue;
   out[0]=14;out[1]=19;out[2]=32;out[3]=roundf(s*103);
  }else{
   V p=unproj(x,y,d);
   float s=shadow(p,1);
   float ao=0,edge=0;
   for(int k:{1,4,9,19})for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++)if(dx||dy){
     float dd=buff[i+(dy*W+dx)*k].z-d;
     if(dd>k*.22f && dd<42)ao+=min(1.f,dd*3.f/k)*(1.f-dd/52.f);
     if(k==1&&dd<-.48f)edge+=dy<0?.07f:dy==0?.04f:.01f;
   }
   l=l*(1-.245f*s)*(1-.021f*ao);
   // Patchy pigment, rubbed high points and narrow runoff marks on walls.
   float n=.21f*noise(x,y)+.136f*noise(x/3,y/3)+.042f*noise(x/11,y/11);
   float stain=noise(int(180+2*p.x-2*p.y),int(180+p.x+p.y))+.4f*noise(x/2,y/12);
   n-=max(0.f,stain-.28f)*.19f;
   if(c==cement || c==silver || c==steel)n+=.08f*noise(x/8,y/9);
   l*=1+n;
   for(int j=0;j<3;j++){
    float a=(c>>(16-j*8))&255;
    float v=(c&lite)?a*1.08f:(a*l+edge*(114.f+90.f*noise(x/3,y/3))+(1-l)*(j==2?12:3)-4.f+1.45f*j);
    out[j]=clamp(v+.5f,0.f,255.f);
   }
   out[3]=255;
  }
  minx=min(x,minx);miny=min(y,miny);maxx=max(x,maxx);maxy=max(y,maxy);
 }
 minx=(minx-12)&~1;miny=(miny-12)&~1;maxx=(maxx+14)&~1;maxy=(maxy+14)&~1;
 FILE *fp=fopen(base.c_str(),"wb");fprintf(fp,"%d %d %d %d\n",maxx-minx,maxy-miny,OX-minx,OY-miny);
 for(int y=miny;y<maxy;y++)fwrite(&rgba[(minx+y*W)*4],4,maxx-minx,fp);fclose(fp);
}
// Surface detailing. Local coordinates u follow the front wall, v moves outward.
struct Wall{
 float x,y;bool east;
 V at(float u,float v,float z){return east?V(x+v,y+u,z):V(x+u,y+v,z);}
 void slab(float u,float z,float w,float h,float depth,C c,float margin=0){
  V p=at(u,depth*.5f+margin-.12f,z);
  box(p.x,p.y,z,east?depth:w,east?w:depth,h,c,0,.13);
 }
 void stripe(float u,float z,float w,float h,float margin=0){
  slab(u,z,w,h,.4,black,margin);
  for(float x=u-w/2;x<=u+w/2-h*1.25f;x+=h*1.55f){
   float o=margin+.32f;
   q(at(x,o,z),at(x+.8*h,o,z),at(x+1.31*h,o,z+h),at(x+.51*h,o,z+h),hazard);
  }
 }
 void vent(float u,float z,float w,float h,int n,float off=0){
  slab(u,z,w,h,.74,black,off);
  for(int i=0;i<n;i++)slab(u,z+(i+.32f)*h/n,w-.62,h/n*.42f,1.1,steel,off);
 }
 void panes(float u,float z,float w,float h,int n,float off=0){
  slab(u,z-.5f,w+1,h+1,.7,black,off);
  for(int i=0;i<n;i++){
   float a=u-w*.5f+(i+.5f)*w/n,b=w/n-.46;
   slab(a,z,b,h,.9,teal,off);
   slab(a,z+.24f*h,b,.5f*h,1,glass,off);
   slab(a,z+.60f*h,b,.33f*h,1.14,wash,off);
  }
  slab(u,z+h+.35f,w+1.6f,.53f,1.3,steel,off);
 }
 void ribs(float u,float z,float w,float h,int n,C c){
  for(int i=0;i<=n;i++)slab(u-w/2+w*i/n,z,1.0,h,1,c);
 }
 void bay(float u,float z,float w,float h){
  slab(u,z,w,h,1,coal);slab(u,z,w-2,h-1,1.3,black);
  vent(u,z+h*.24,w-2.4,h*.63,int(h*.5),1.5);
  for(int i:{-1,1}){
   slab(u+i*w*.49f,z,2,h,3,steel);
   slab(u+i*w*.49f,z+1,1.85,h*.39f,3.4,amber);
   slab(u+i*w*.49f,z+h-2.2f,1.2,1.2,3.1,flash);
  }
  stripe(u,z+h-1.3,w-2,1.9,1.7);
 }
};
void base(float width,bool wet=false){
 float a=width/2,b=a*.5f;
 box(0,0,.08,a,a,2.65,wet?steel:coal,4);
 box(0,0,2.44,a-.6,a-.6,1.06,wet?bluegray:cement,4,.25);
 float k=a/5;
 for(int i=0;i<5;i++)for(int j=0;j<5;j++){
   float x=(i-2)*k,y=(j-2)*k;
   box(x,y,3.45,k-.34,k-.34,.23,wet?(i==1||i==3?steel:bluegray):((i+j)%3?cement:0x888b80),i%4==0&&j%4==0?4:0,.04);
 }
 for(int s:{-1,1})for(int t:{-1,1}){
   box(s*(b-4.5),t*(b-4.5),2,6,6,2.2,coal,1);
   box(s*(b-4.5),t*(b-4.5),4,4.4,4.4,.64,team,1);
   cyl(s*(b-4.5),t*(b-4.5),4.64,1,.3,amber,-1,8);
 }
 for(bool e:{false,true}){
   Wall wall={e?b:0,e?0:b,e};
   wall.stripe(0,.7,a*.28f,1.8);
   for(int s:{-1,1})wall.slab((b-7)*s,.6,6.3,2.83,1.5,steel);
 }
}
void bunker(float x,float y,float z,float w,float d,float h,C c,C roof,float t=2){
 box(x,y,z,w+1.6,d+1.6,2.4,coal,t);
 box(x,y,z+1.85,w,d,h-2.45,c,t);
 box(x,y,z+h-2,w+1.35,d+1.35,1.7,coal,t);
 box(x,y,z+h-.32,w+1,d+1,1.12,roof,t);
 box(x,y,z+h+.75,w-2,d-2,.42,roof,t,.14);
}
void mast(float x,float y,float z,float h,C c=steel){
 cyl(x,y,z,h*.078,h*.14,coal,h*.062,8);
 cyl(x,y,z+h*.12,h*.052,h*.42,c,h*.027,8);
 cyl(x,y,z+h*.54,h*.022,h*.46,silver,h*.012,7);
 cyl(x,y,z+h*.65,.72,.85,coal,-1,8);
 globe(x,y,z+h,.81,.8,beacon);
}
void fan(float x,float y,float z,float r){
 box(x,y,z,2.4*r,2.4*r,1.4,coal,1);
 cyl(x,y,z+1.36,r,1,steel);cyl(x,y,z+2.27,r*.82,.28,black);
 for(int i=0;i<5;i++){
  float a=i*2*pi/5;V o(x,y,z+2.59);V t(cosf(a)*r,sinf(a)*r,0);
  V v=t.cross(Z);q(o,o+t*.68f+v*.24f,o+t*.65f-v*.19f,o+t*.18f-v*.15f,bluegray);
 }
 cyl(x,y,z+2.5,r*.235,.55,silver,-1,9);
}
void stores(float x,float y,float z){
 for(int i=0;i<2;i++){
   box(x+i*4,y,z,3.9,5.4,3.3,i?ochre:brown,.25);
   for(int j:{-1,1})box(x+i*4,y+j*1.43,z+.05,4,.45,3.45,nut);
 }
}
void banner(float x,float y,float z,float h){
 pipe({x,y,z},{x,y,z+h},.5,silver);
 cyl(x,y,z,1.15,3,steel);
 globe(x,y,z+h,.9,.79,hazard);
 V post(x,y,z+h-1);
 for(int i=0;i<16;i++){
  auto point=[&](int i,float d){
    float t=i/16.f;
    return post+V(t*10.f,1.7f*sinf(t*6)-t*4,-d-.95f*sinf(t*6)-t*.4f);
  };
  q(point(i,0),point(i+1,0),point(i+1,7.5),point(i,7.5),i<7?hi:team);
  q(point(i,1.2),point(i+1,1.2),point(i+1,2.7),point(i,2.7),0xb6dad6 + lite);
 }
}


void handrail(V p,V q,float height,int count,C col=ochre){
 V top=Z*height;
 pipe(p+top,q+top,.36,col,6);
 pipe(p+top*.51,q+top*.51,.22,steel,5);
 for(int i=0;i<=count;i++){
  V b=p+(q-p)*(i/(float)count);
  pipe(b,b+top,.42,col,6);
 }
}
void beaconPad(float x,float y,float z){
 box(x,y,z,1.93,1.93,1.65,coal);
 box(x,y,z+1.6,1.74,1.74,1.53,flash,0,.41);
}
void hq(){
 base(190);
 // Split-level operations bunker and armoured gallery.
 bunker(-3,-3,3.5,76,76,12,steel,pewter,7);
 for(bool e:{true,false}){
  Wall f={e?35.f:-3.f,e?-3.f:35.f,e};
  f.ribs(0,5,60,9,8,bluegray);
  for(int s:{-1,1})f.vent(21*s,7,11,7,4);
  f.bay(0,4,18,10);
 }
 for(int s:{-1,1}) {
  float x=s*27-3;
  bunker(x,0,14,17,55,10,bluegray,shade,2);
  arch(x,0,25,17,54,3,2,team,1);
  for(int j=-1;j<=1;j++){
   box(x,14*j,28,12.6,13.6,.7,hi,1);
   for(int t:{-1,1})box(x+t*4,14*j,28.62,.92,12,.3,team);
  }
  Wall a={x,27.5,false};a.panes(0,17,11,3,4);
  // Roof flashings and identification bars.
  for(int k:{-1,1}){
   float y=12*k;
   box(x,y,28.73,10.5,1.54,.19,cream);
   box(x,y+k*2.3,28.73,10.5,.79,.19,bright);
   box(x+s*8,9*k,15.7,2.8,4.05,9.3,steel,.23);
   box(x+s*8.4,9*k,24.9,2.15,3.75,1.48,silver,.23);
  }
  handrail(V(x-7,31,16.45),V(x+7,31,16.45),2.44,3);
  beaconPad(x,30,16.47);
 }
 bunker(-3,-3,15.4,36,39,20,silver,coal,5);
 for(bool e:{true,false}){
  Wall a={e?15.f:-3,e?-3.f:16.5f,e};
  a.panes(0,25,26,6,8);
  a.slab(0,21.3,26,2.5,1,team);
  a.slab(0,19.9,27,1,1.17,hi);
 }
 // Canted upper control deck with dark wraparound glazing.
 arch(-3,-3,36,36,38,5,5,team,4);
 cyl(-3,-3,41,12,4,coal,-1,8);
 cyl(-3,-3,44,14,3,team,18,8);
 cyl(-3,-3,47,17.9,1.8,black,-1,8);
 cyl(-3,-3,48.6,17.4,6,teal,18.7,8);
 for(int i=0;i<8;i++){
  float a=i*pi/4;
  float x=-3+16.4*cosf(a),y=-3+16.4*sinf(a);
  V u(-sinf(a),cosf(a),0),n(cosf(a),sinf(a),0);
  for(int j=-1;j<=1;j++){
   V p=V(x,y,49.3)+u*(j*4.66f),t=n*.93+Z*4.3;
   q(p-u*2.04,p+u*2.04,p+u*2.04+t,p-u*2.04+t,glass);
   q(p-u*2.04+t*.55f,p+u*2.04+t*.55f,p+u*2.04+t,p-u*2.04+t,wash);
  }
  pipe(V(x,y,48.5)+u*7,V(x,y,55)+u*7+n*1.4,.73,coal);
 }
 cyl(-3,-3,54.4,20,2,coal,-1,8);
 cyl(-3,-3,56.3,20.4,2.8,hi,17.6,8);
 cyl(-3,-3,59,17.4,.8,shade,-1,8);
 cyl(-3,-3,59.8,15.5,1.2,team,-1,8);
 cyl(-3,-3,61,8.4,1.7,coal,-1,10);
 cyl(-3,-3,62.6,7,.6,cream,-1,10);
 globe(-3,-3,63,6,4,pewter,true);
 banner(-10,1,61,21);
 mast(4,-8,61,28);mast(-12,-8,61,15);
 for(int j:{-1,1}) {
   float x=10+j*1.1;
   pipe({x,-4,72},{x,4,72},.3,steel);
   pipe({4,-8,71},{x,-4,72},.45,coal);
 }
 mast(-27,22,29,15);mast(23,-28,23,32,red);
 // Forecourt and gangway.
 for(int i=0;i<7;i++)box(-3,45-i*1.23,3.54,16,1.53,.62+i*.55,silver);
 stores(8,39,3.62);stores(39,12,3.62);
 for(int t:{-1,1}) {
  box(-3+t*10,40,3.5,2,11,3.5,steel);
  cyl(-3+t*10,44,7,1.05,1.4,flash);
 }
 fan(-10,25,16.5,4);fan(1,25,16.5,4);
 fan(28,-33,16.5,4);
 handrail(V(32,-17,16.45),V(32,16,16.45),2.81,6);
 for(float t:{-10.f,9.f}){
  box(33.8,t,16.5,2.3,9,.78,steel);
  box(33.8,t,17.2,1.72,8.5,.54,team);
 }
 for(int t:{-1,1}){
  box(19.5f,t*17.f,4,12,1,1.8,amber);
  cyl(-3+t*11,26,16.5,1.82,1.8,steel);
  cyl(-3+t*11,26,18.3,1.29,1.3,silver);
 }
}
void stack(float x,float y,float z,float r,float h){
 cyl(x,y,z,r*1.18,h*.13,coal,r*1.13);
 cyl(x,y,z+h*.12,r*1.07,h*.50,steel,r*.9);
 for(int k=0;k<10;k++){
  float a=k*pi*.2;
  pipe({x+r*1.08f*cosf(a),y+r*1.08f*sinf(a),z+h*.10f},{x+r*.89f*cosf(a),y+r*.89f*sinf(a),z+h*.6f},.65f,silver);
 }
 cyl(x,y,z+h*.31,r*1.11,h*.12,team,r*1.08);
 cyl(x,y,z+h*.43,r*1.1,h*.025,hi,r*1.09);
 cyl(x,y,z+h*.60,r*.97,h*.06,coal);
 cyl(x,y,z+h*.59,r*.95,h*.028,ochre);
 cyl(x,y,z+h*.65,r*.94,h*.22,team,r*1.25);
 cyl(x,y,z+h*.87,r*1.28,h*.07,hi,r*1.31);
 cyl(x,y,z+h*.94,r*1.3,h*.06,bluegray);
 cyl(x,y,z+h*.998,r*1.1,.38,black);
 cyl(x,y,z+h+.34,r*.94,.42,0xf48d2d + lite);
 cyl(x,y,z+h+.74,r*.79,.38,black);
}
void power(){
 base(114);
 bunker(0,-4,3.5,43,39,12,steel,pewter,4);
 stack(-9,-5,16,7.8,38);
 stack(10,-5,16,7.8,38);
 for(int i:{-1,1}){
   float x=i*9;bend({V(x,0,27),V(x,9,27),V(x,13,23),V(x,13,13),V(x,20,13)},2.25,steel);
   pipe({x,8,27},{x,10,27},2.57,ochre);
 }
 bunker(0,17,3.5,34,11,10,silver,team);
 box(0,17,14.1,25,8,1.4,hi);
 Wall a={0,22.5,0};a.panes(8,8,9,2.8,3);a.vent(-5,6,13,5,3);
 Wall b={21.5,-4,1};b.vent(0,6,24,6,4);b.stripe(0,12,24,2);
 for(float x:{-4,0,4}) {
   bend({V(17,x,8),V(24,x,8),V(24,x,4)},1.04,ochre);
 }
 mast(-18,11,16,24);
 for(float x:{-9.f,9.f}){
  handrail(V(x+7.98,7,16.53),V(x+7.98,-16,16.53),2.75,5);
  box(x,17,15.5,1.86,6,.39,cream);
 }
 for(int i=0;i<2;i++){
  V a(15.4,1+i*2,18),b(15.4,13+i*2,18);
  pipe(a,b,1.02,ochre);
  pipe(b,b-Z*9,1.02,ochre);
 }
 beaconPad(-12,11,16.56);
 beaconPad(12,11,16.56);
}

#include "structures-works.inc"
#include "structures-infrastructure.inc"
#include "structures-defense.inc"
#ifndef TIDE_MODELS
#include "structures-main.inc"
#endif

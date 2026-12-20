// Build the WebGL mesh pack from the very same original miniatures as the
// fallback sheets. c++ -O3 -std=c++17 tools/models.cpp -o /tmp/tide-models
// /tmp/tide-models art/models.bin
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
#include <cstdio>
#include <cstdint>
#include <vector>
#include <map>
#include <string>
#include <utility>
#include <stdexcept>
using namespace std;

#define TIDE_MODELS
// 0 fixed, 1 forward gun, 2 aft gun, 3 scanner, 4 rotor, 5/6 legs.
using Joint=array<int,3>;
Joint currentJoint;
void joint(int type,double x=0,double y=0) {
 currentJoint={type,int(round(x*128)),int(round(y*128))};
}
namespace unit {
#include "unitsDriver.cpp"
#include "units-detail.inc"
}
using P=unit::V;
struct Face {P a,b,c; int color; Joint mount;};
vector<Face> faces;
namespace building {
template<class V> void modelFace(V a,V b,V c,unsigned int rgb) {
 // The structure modeller uses oblique local axes. Store orthogonal game units.
 auto p=[](V v)->P{return {v.x-v.y,v.x+v.y,v.z*sqrt(2.)};};
 faces.push_back({p(a),p(b),p(c),int(rgb),currentJoint});
}
#include "structures.cpp"
}

vector<Face> model(string name,void(*fn)(),int red){
 faces.clear();joint(0);
 if(fn){
  using namespace building;
  directionIndex=0;
  team=red?0xd33024:0x1665ae;hi=red?0xf64734:0x298de3;
  shade=red?0x871c1e:0x103f6e;bright=red?0xff8b52:0x69c8ff;
  fn();
 }else{
  unit::draw(name.c_str(),red,0,1,1,1,0,0,nullptr);
  unit::finishUnit(name);
  for(auto f:unit::tris){
   auto q=[](double x){return int(clamp(round(x),0.,255.));};
   int rgb=q(f.color.x)*65536+q(f.color.y)*256+q(f.color.z);
   faces.push_back({f.a,f.b,f.c,rgb,f.part});
  }
 }
 return faces;
}
using Point=array<int,3>;
using Paint=pair<int,int>;
struct Mesh {
 vector<Point> v;
 vector<Paint> palette;
 vector<array<int,4>> triangles;
 vector<int> sky,seen;
 map<Point,int> index;
 int vertex(P p){
  Point key={int(round(p.x*128)),int(round(p.y*128)),int(round(p.z*128))};
  auto it=index.emplace(key,v.size());
  if(it.second)v.push_back(key);
  return it.first->second;
 }
 void add(Face f,int red){
  auto n=(f.b-f.a).cross(f.c-f.a);
  if(n.dot(n)<1.e-10)return;
  Paint col={f.color,red};
  auto i=find(palette.begin(),palette.end(),col)-palette.begin();
  if(i==palette.size())palette.push_back(col);
  triangles.push_back({vertex(f.a),vertex(f.b),vertex(f.c),int(i)});
 }
 // Remove interior faces, and bake an ambient visibility term. Sample each
 // moving part independently so that gun rotation can't reveal a hole.
 void bake(bool fixed){
  sky.assign(v.size(),0);seen.assign(triangles.size(),0);
  int samples=0;
  for(int level=0;level<3;level++){
   int count=fixed?8:16;
   for(int j=0;j<count;j++){
    double yaw=(j+level*.333)*2*unit::PI/count,el=(level==0?.285:level==1?.6:1.13);
    if(fixed&&j==0)yaw=0;
    P side={cos(yaw),-sin(yaw),0},eye={sin(yaw)*cos(el),cos(yaw)*cos(el),sin(el)},up=side.cross(eye);
    vector<P> p;
    double left=1e6,right=-1e6,bottom=1e6,top=-1e6;
    for(auto raw:v){
     P pt=P{double(raw[0]),double(raw[1]),double(raw[2])}*(1./128);
     P a={pt.dot(side)*5,pt.dot(up)*5,pt.dot(eye)};
     left=min(left,a.x);right=max(right,a.x);bottom=min(bottom,a.y);top=max(top,a.y);
     p.push_back(a);
    }
    int w=int(ceil(right-left))+4,h=int(ceil(top-bottom))+4;
    for(auto& a:p){a.x+=1-left;a.y+=1-bottom;}
    vector<float> z(w*h,-1.e4f);
    vector<int> id(w*h,-1);
    for(int i=0;i<triangles.size();i++){
     auto [a,b,c,col]=triangles[i];
     unit::raster(p[a],p[b],p[c],w,h,[&](int x,int y,double,double,double d){
      int at=x+y*w;
      if(d>=z[at]-1.e-5){z[at]=d;id[at]=i;}
     });
    }
    for(auto i:id)if(i>=0)seen[i]=1;
    for(int i=0;i<p.size();i++){
     auto a=p[i];
     float gap=z[int(a.x+.5)+int(a.y+.5)*w]-a.z;
     if(gap<.34f)sky[i]++;
    }
    samples++;
   }
  }
  for(auto& s:sky)s=int(round(255.*s/samples));
 }
};
using Bytes=vector<unsigned char>;
void writeByte(Bytes& b,int i){if(i<0||i>255)throw range_error("byte");b.push_back(i);}
void word(Bytes& b,int i){if(i< -32768||i>65535)throw range_error("word");b.push_back(i&255);b.push_back(i>>8&255);}
void pack(Bytes& out,string name,void(*fn)()=nullptr){
 auto a=model(name,fn,0),b=model(name,fn,1);
 if(a.size()!=b.size()||a.empty())throw logic_error(name);
 map<Joint,Mesh> parts;
 for(int i=0;i<a.size();i++)parts[a[i].mount].add(a[i],b[i].color);
 size_t start=out.size();
 writeByte(out,name.size());out.insert(out.end(),name.begin(),name.end());writeByte(out,parts.size());
 int total=0;
 for(auto& [j,m]:parts){
  m.bake(fn&&j[0]==0);
  vector<int> remap(m.v.size(),-1);
  Bytes indices,points;
  int count=0;
  for(int i=0;i<m.triangles.size();i++)if(m.seen[i]){
   auto f=m.triangles[i];
   for(int k=0;k<3;k++){
    int idx=f[k];
    if(remap[idx]<0){
     remap[idx]=count++;
     for(auto c:m.v[idx])word(points,c);
     writeByte(points,m.sky[idx]);
    }
    word(indices,remap[idx]);
   }
   writeByte(indices,f[3]);total++;
  }
  writeByte(out,j[0]);word(out,j[1]);word(out,j[2]);
  word(out,count);word(out,indices.size()/7);writeByte(out,m.palette.size());
  for(auto [x,y]:m.palette){
   for(int c:{x,y})for(int s:{16,8,0})writeByte(out,c>>s&255);
   writeByte(out,x>>24);
  }
  out.insert(out.end(),points.begin(),points.end());
  out.insert(out.end(),indices.begin(),indices.end());
 }
 printf("%12s %6zu -> %5d faces, %6zu bytes\n",name.c_str(),a.size(),total,out.size()-start);
}
int main(int argc,char** argv){
 if(argc!=2)return 1;
 Bytes out={'I','T','M',1};
 for(string name:{"tank","heavy","scout","miner","minerfull","mcv","siege","flakcar","volley","repairvan",
    "fighter","jet","heli","boat","ship","frigate","tender","rifle","rocket","engineer","medic"})pack(out,name);
 using namespace building;
 for(auto [name,fn]:vector<pair<string,void(*)()>>{
    {"hq",hq},{"power",power},{"refinery",refinery},{"barracks",barracks},{"factory",factory},
    {"radar",radar},{"lab",lab},{"airfield",airfield},{"dock",dock},{"turret",turret},{"flak",flak},
    {"sam",sam},{"missile",missile},{"oil",oil}})pack(out,name,fn);
 FILE* fp=fopen(argv[1],"wb");
 if(!fp||fwrite(out.data(),1,out.size(),fp)!=out.size()||fclose(fp))return 2;
 printf("Total %zu bytes\n",out.size());
}

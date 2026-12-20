#include "units.cpp"
extern "C" void draw(const char* name,int teamId,int angle,int ss,int width,int height,int ax,int ay,unsigned char* dst){
 string id(name);tris.clear();team(teamId);
 if(id=="tank"||id=="heavy")tank(id=="heavy");
 if(id=="scout")scout();
 if(id=="miner"||id=="minerfull")miner(id=="minerfull");
 if(id=="flakcar")flakcar();
 if(id=="repairvan")repairvan();
 if(id=="mcv")mcv();
 if(id=="siege")siege();
 if(id=="volley")volley();
 if(id=="heli")heli();
 if(id=="jet")jet();
 if(id=="fighter")fighter();
 if(id=="boat")boat();
 if(id=="tender")tender();
 if(id=="ship"||id=="frigate")warship(id=="ship");
 const char* infantry[]={"rifle","rocket","engineer","medic"};
 for(int k=0;k<4;k++)if(id.find(infantry[k])==0)
    soldier(k,id.back()=='A'?1:id.back()=='B'?-1:0);
 if(dst)render(dst,width,height,ax,ay,angle,ss,id!="heli"&&id!="jet"&&id!="fighter"&&id!="frigate"&&id!="ship"&&id!="boat"&&id!="tender");
}

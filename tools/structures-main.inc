
int main(int argc,char**argv){
 if(argc!=2)return 1;
 vector<pair<string,void(*)()>> cases={
  {"hq",hq},{"power",power},
  {"refinery",refinery},{"barracks",barracks},{"factory",factory},
  {"radar",radar},{"lab",lab},{"airfield",airfield},{"dock",dock},
  {"turret",turret},{"flak",flak},{"sam",sam},{"missile",missile},{"oil",oil},
 };
 for(int i=0;i<=2;i++){
  team=i==0?0x1665ae:i==1?0xd33024:0xde8b14;
  hi=i==0?0x298de3:i==1?0xf64734:0xffb320;
  shade=i==0?0x103f6e:i==1?0x871c1e:0x975b14;
  bright=i==0?0x69c8ff:i==1?0xff8b52:0xffde65;
  for(auto& [name,draw]:cases){
   if(i==2&&name!="oil")continue;
   bool rotates=(name=="turret" || name=="flak" || name=="sam");
   for(directionIndex=rotates?0:-1;directionIndex<(rotates?8:0);directionIndex++){
    fill(buff.begin(),buff.end(),Pixel());
    fill(shadows.begin(),shadows.end(),-1e4);
    draw();
    string suffix=rotates?"_"+to_string(directionIndex):"";
    save(string(argv[1])+"/"+name+to_string(i)+suffix+".raw");
   }
  }
 }
}

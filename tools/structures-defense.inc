int directionIndex=-1;
void batteryBase(){
 base(80);
 arch(0,0,3.6,31,31,7,4,steel,4);
 for(int i=0;i<2;i++){
  Wall f={i?12.f:0.f,i?0.f:12.f,bool(i)};
  f.stripe(0,7,12,1.6,1.6);
 }
 cyl(0,0,10,13.5,4,coal,-1,12);
 cyl(0,0,11,13.8,2,team,-1,12);
 cyl(0,0,14,12,2.5,bluegray,-1,16);
 for(int i=0;i<12;i++){
  float a=i*pi/6;
  cyl(11.15*cosf(a),11.15*sinf(a),16.2,.72,.65,coal,-1,7);
 }
}
void turret(){
 batteryBase();
 joint(1);
 C tint=hi;
 float a=(directionIndex<0?7.f:directionIndex)*pi/4-pi*.25f;
 V D(cosf(a),sinf(a),0),U=D.cross(Z),o(0,0,21.5);
 cyl(0,0,16.5,9.5,2.4,black,-1,12);
 cyl(0,0,18.8,9.3,5.2,team,8.25,8);
 cyl(0,0,24,8.25,2.7,tint,5.5,8);
 cyl(0,0,26.6,4.6,1.2,coal,-1,10);
 cyl(0,0,27.8,3.86,.62,steel,-1,10);
 for(int i:{-1,1}) {
  V c=o+U*(i*6.4f);
  tube(c-D*6,c+D*5,3.2,3.4,hi,8);
  pipe(c+D*4,c+D*6,2.8,coal);
  V f=o+U*(2.44f*i)+Z*.34f;
  V forward=D+Z*.135;
  tube(f+forward*5,f+forward*14,2.4,2.15,steel,10);
  pipe(f+forward*11,f+forward*13.4,2.3,team);
  pipe(f+forward*14,f+forward*25,1.42,coal);
  pipe(f+forward*23,f+forward*27,1.94,steel);
  pipe(f+forward*25,f+forward*26,2,amber);
  pipe(f+forward*26.5,f+forward*27.3,1.45,black);
 }
 V sight=o-D*5+U*4;
 mast(sight.x,sight.y,24,7.8);
}
void flak(){
 batteryBase();
 joint(1);
 float a=(directionIndex<0?1.f:directionIndex)*pi/4-pi*.25f;
 V D(cosf(a),sinf(a),0),U=D.cross(Z),O(0,0,24);
 V A=(D*.56f+Z*.85f).unit(),T=A.cross(U);
 cyl(0,0,16.5,8,5.6,team,6.5,8);
 pipe(O-U*7,O+U*7,4.4,steel);
 cyl(0,0,20,4.45,8,hi,3.7,8);
 globe(0,0,28,3,2.61,cream,true);
 for(int side:{-1,1}){
  V p=O+U*(7.f*side)+Z*1.2f;
  auto section=[&](float l,float r){
   V c=p+A*l;
   return vector<V>{c+U*r+T*r,c+U*r-T*r,c-U*r-T*r,c-U*r+T*r};
  };
  auto block=[&](float lo,float h,float r,C c){
   auto low=section(lo,r),high=section(lo+h,r);join(low,high,c);cap(low,c);cap(high,c);
  };
  block(-8,19,4.44,team);
  block(-7,1.7,4.65,steel);
  block(-1.35,3.3,4.6,hi);
  block(7,2.45,4.6,amber);
  block(10,1.42,4.7,coal);
  for(int k:{-1,1})for(int j:{-1,1}){
    V c=p+U*(j*2.17f)+T*(k*2.17f);
    pipe(c+A*11.38,c+A*12.4,1.98,steel,10);
    pipe(c+A*12.35,c+A*12.6,1.5,black,10);
    if(k>0)tube(c+A*12.6,c+A*16,1,.17,cream,8);
  }
  pipe(p+A*5+U*(side*4.7f),p+A*5+U*(side*5.5f),1.36,coal,8);
 }
}
void frame(V base,float h,float width,C c,int floors){
 for(int i:{-1,1})for(int j:{-1,1}){
  V corner=base+V(i,j)*width*.5f;
  pipe(corner,corner+Z*h,.77,c,6);
  for(int k=0;k<floors;k++){
   V low=corner+Z*(k*h/floors);
   V end=i==j?V(-i*width,0):V(0,-j*width);
   pipe(low,low+end,.47,steel,6);
   pipe(low,low+end+Z*(h/floors),.48,c,5);
   pipe(low+Z*(h/floors),low+end,.34,c,5);
   pipe(low+Z*(h/floors),low+Z*(h/floors)+end,.53,c,5);
  }
 }
}
// Long-range sky battery. The fixed tracking dish sits on the corner
// of the control bunker. The rack and its three elevated pods turn together.
void sam(){
 base(108);
 bunker(0,0,3.55,39,39,9,steel,shade,4);
 for(bool east:{true,false}){
  Wall f={east?19.5f:0.f,east?0.f:19.5f,east};
  f.vent(-5,6,13,4.3,3);
  f.stripe(9,7,10,2.7);
  f.slab(15,9.5,1.51,1.45,.96,flash);
 }
 // The tracking tower is offset sideways to keep its silhouette distinct.
 box(-18,18,3.66,10.5,10.5,10,coal,1.5);
 frame(V(-18,18,13),16,6.2,steel,3);
 box(-18,18,28,8.2,8.2,2.3,hi,1.4);
 dish(-18,18,30.3,7.8,V(.35,1,.55));
 mast(16,-17,13.75,17.4);
 beaconPad(16,16,13.75);
 cyl(0,0,13.65,17,2,coal,-1,16);
 cyl(0,0,15.65,16,4,team,14,16);
 cyl(0,0,19.65,14,1.8,hi,-1,16);
 cyl(0,0,21.4,13.1,2.4,coal,-1,16);
 for(int i=0;i<16;i++){
  float a=i*pi/8;
  cyl(12*cosf(a),12*sinf(a),23.7,.78,.44,silver,-1,6);
 }
 joint(1);
 float a=directionIndex*pi/4-pi*.25f;
 V D(cosf(a),sinf(a)),U=D.cross(Z),O(0,0,32);
 V A=(D*.56f+Z*.83f).unit(),B=U.cross(A);
 cyl(0,0,23.7,9.1,6.8,team,7,10);
 pipe(O-U*14.8,O+U*14.8,4.8,steel,14);
 for(int side:{-1,1}){
  V e=O+U*side*12.2;
  pipe(e,e+U*side*3.3,4.95,team,12);
  pipe(e+U*side*3.3,e+U*side*4,3.86,hi,12);
  pipe(e+U*side*4,e+U*side*4.35,1.93,amber,10);
 }
 // Two rigid rails cross the backs of the tubes.
 for(float t:{-3.f,8.f}){
  V p=O+A*t-B*2.8;
  pipe(p-U*12,p+U*12,2.2,coal,6);
  pipe(p-U*12-B*.8,p+U*12-B*.8,1.92,hi,6);
 }
 for(int i=-1;i<=1;i++){
  V p=O+U*(i*9.8f)+B*2.2f+A*(i==0?3.1f:0.f);
  pipe(p-A*11,p+A*16,4.36,team,14);
  pipe(p-A*11.4,p-A*8,4.57,coal,14);
  pipe(p-A*7.95,p-A*6.7,4.6,silver,14);
  pipe(p+A*2,p+A*7.3,4.53,hi,14);
  pipe(p+A*8.7,p+A*10.6,4.59,hazard,14);
  pipe(p+A*12.8,p+A*16.95,4.64,steel,14);
  pipe(p+A*15.8,p+A*17,4.76,silver,14);
  pipe(p+A*17,p+A*17.28,3.94,black,14);
  pipe(p+A*17.28,p+A*21.3,3.07,cream,14);
  tube(p+A*21.3,p+A*28.5,3.07,.18,scarlet,14);
 }
}
void missile(){
 base(118);
 // Recessed launcher, split silo blast doors and trussed support.
 arch(0,0,3.5,46,46,7,3,bluegray,4);
 cyl(0,0,10.4,20.1,2.4,team,-1,12);
 cyl(0,0,12.8,17.4,1.78,coal);
 cyl(0,0,14.58,15.2,.56,black);
 for(int i=0;i<16;i++){
   float a=i*pi/8;
   V p(cosf(a)*17.5f,sinf(a)*17.5f,14.65f);
   pipe(p+V(-1,0,0),p+V(1,0,0),.65,i%2?amber:coal,6);
 }
 for(int i:{-1,1}){
  float x=17.8*i;
  box(x,2,12.7,11.4,28,6,coal,2.1);
  box(x,2,18.7,11,28,1.5,team,1);
  for(int k=0;k<6;k++)box(x,-8+k*4,20.1,8,3.64,.62,hi,.7);
  Wall f={x,16,false};f.stripe(0,15.3,8,2.55);
  box(x,18.6,8.5,7,4.7,3.45,steel,1.2);
  cyl(x,18.6,11.9,1.2,1.4,beacon);
 }
 frame(V(-10,-16,10.3),51,6,ochre,7);
 for(int k=0;k<4;k++){
   box(-9,-12,20+k*13,10,17,1.45,steel);box(-9,-12,21.4+k*13,10,17,.88,amber);
 }
 box(-10,-16,61,9,8,2,ochre);
 mast(-10,-16,63,11);
 box(13,-18,10,13,9,13,team,2);
 fan(13,-18,23.1,3.1);
 V source(0,1,14.7);
 cyl(0,1,14.7,6.6,5,steel,5.8);
 cyl(0,1,19.6,5.6,28,cream);
 cyl(0,1,19.7,5.7,6,team);
 cyl(0,1,31,5.7,1.2,steel);
 cyl(0,1,43,5.7,4.6,team);
 cyl(0,1,47.6,5.6,9,silver,4.55);
 cyl(0,1,56.6,4.55,11,scarlet,.12);
 for(int i=0;i<4;i++){
  V p(cosf(i*pi/2),sinf(i*pi/2),0);
  tri(source+p*5+Z*2,source+p*10+Z*2,source+p*5+Z*17,hi);
 }
 stores(-4,22,3.62);
}
void oil(){
 base(90);
 // Crude-oil nodding horse and storage vat.
 silo(-11,-9,3.6,7,15);
 box(7,0,3.53,17,25,2.7,steel,1.3);
 box(10,-6,6.21,12,10,9,team,1.41);
 box(10,-6,14.7,12,10,1.5,steel);
 Wall motor={16,-6,true};motor.vent(0,8,7,5,3);
 for(int i:{-1,1}){
  V crest(1.f,3+i*4.f,30);
  for(int j:{-1,1})pipe(V(1.f+j*6,3+i*4.f,6),crest,1.26,team,7);
  pipe(V(-2,3+i*4.f,17),V(4,3+i*4.f,17),.74,steel,7);
 }
 pipe(V(1,-3,29),V(1,9,29),2.5,coal);
 box(1,3,29,6.8,10,2.43,steel);
 // Counterbalance wheels and shiny piston rods.
 pipe(V(13,-2,14),V(13,10,14),3.51,steel,12);
 for(int i:{-1,1}){
  V c(13.f,4.f+i*5,14.f);
  pipe(c,c+V(0,i*.79f,0),5.4,coal,14);
  pipe(c+V(0,i*.79f,0),c+V(0,i*1.14f,0),3.72,team,14);
  pipe(c+V(0,i*1.14f,0),V(13.f,4.f+i*4,28.f),.7,silver);
 }
 V back(17,3,27.8),front(-15,3,36.6);
 V step=(front-back)*.2;
 for(int j=0;j<5;j++){
  V p=back+step*j;
  for(int k:{-1,1}){
   V offset=V(0,k*1.8,0);
   pipe(p+offset,p+offset+step,1.87,team,6);
   pipe(p+offset+Z*1.47,p+offset+step+Z*1.47,.78,hi,6);
   pipe(p+offset-Z*1.47,p+offset+step-Z*1.47,.78,shade,6);
  }
 }
 pipe(V(-15,3,38),V(-17,3,30),3.64,team,7);
 pipe(V(-17,3,33),V(-16,3,26),3,amber,7);
 pipe(V(-17,3,26),V(-17,3,5),.43,silver);
 cyl(-17,3,4,2,4,coal);
 bend({V(-17,3,6),V(-17,14,6),V(7,14,6),V(7,8,6)},1.26,silver);
 for(int j=0;j<3;j++){
  float x=2+j*5;
  cyl(x,16,3.7,2.3,6,team);
  for(float z:{5.f,8.f})cyl(x,16,z,2.57,.65,coal);
  cyl(x,16,9.6,2.27,.43,hi);
 }
}

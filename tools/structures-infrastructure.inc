// Adjustable parabolic antenna on its yaw and elevation cradle.
void dish(float x,float y,float z,float r,V direction){
 V d=direction.unit(),u=Z.cross(d).unit(),v=d.cross(u);
 V axis=V(x,y,z);
 tube(axis,axis+Z*(r*.66f),r*.38f,r*.23f,steel,12);
 tube(axis+Z*(r*.15f),axis+Z*(r*.27f),r*.34f,r*.34f,team,12);
 V o=axis+Z*(r*.70f);
 pipe(o-u*(r*.37f),o+u*(r*.37f),r*.24f,coal);
 V enter=o+d*(r*.24f);
 tube(o,enter,r*.16f,r*.39f,team);
 auto point=[&](int k,float distance){
  float a=k*pi/16;
  return enter+(u*cosf(a)+v*sinf(a))*(r*distance)+d*(distance*distance*r*.34f);
 };
 for(int i=0;i<32;i++) {
  for(int j=0;j<4;j++){
   float a=j*.25f,b=(j+1)*.25f;
   C color=(i%4==0)?0x9fb2b9:enamel;
   q(point(i,a),point(i,b),point(i+1,b),point(i+1,a),color);
   if(i%4==0)pipe(point(i,a),point(i,b),r*.016,steel,6);
  }
  pipe(point(i,1),point(i+1,1),r*.048,team);
  if(i%8==0)pipe(point(i,.83),enter+d*(r*.80f),r*.023,coal);
 }
 tube(enter,enter+d*(r*.86f),r*.064,r*.04,coal);
 tube(enter+d*(r*.76f),enter+d*(r*.92f),r*.11,r*.13,hi);
 pipe(enter+d*(r*.91f),enter+d*r,r*.052,flash);
}
void radar(){
 base(108);
 bunker(0,1,3.6,36,38,11,steel,team);
 Wall a={0,20,false};a.panes(-6,8,13,3,5);a.vent(8,6,9,6,4);
 Wall b={18,1,true};b.vent(-4,6,15,6,4);b.stripe(8,8,8,2);
 cyl(-2,0,15.5,14,2,coal,-1,12);
 cyl(-2,0,17.4,13,5,hi,10,12);
 cyl(-2,0,22.4,9,1,coal);
 joint(3,-2,-2);
 dish(-2,0,23.3,18.1,V(.2,1,.58));
 joint(0);
 handrail(V(-13,18,15.67),V(13,18,15.67),2.79,6);
 mast(14,-13,15.6,41);
 mast(14,-6,15.6,21);
 for(int j=0;j<3;j++)pipe(V(10,-13,43+3*j),V(18,-13,43+3*j),.47,silver);
 box(-18,-6,4,7,14,12,steel,2);
 cyl(-18,-6,16,3,.62,team);
 bend({V(17,5,11),V(22,5,11),V(22,-13,11),V(22,-13,4)},1.25,ochre);
}
void lab(){
 base(142);
 // Multi-faceted spectroscopy roof and paired ion columns.
 bunker(0,-1,3.6,52,53,13,enamel,team,5);
 cyl(-3,-3,17,24.6,3,coal,24,12);
 cyl(-3,-3,20,24,5,hi,21.7,12);
 cyl(-3,-3,25,21.2,2,silver,-1,12);
 cyl(-3,-3,27,20,2,coal);
 auto tile=[&](int i,int j){
  float angle=i*pi/9, elev=j*pi/11;
  return V(-3+19*cosf(angle)*cosf(elev),-3+19*sinf(angle)*cosf(elev),28.5f+18*sinf(elev));
 };
 for(int i=0;i<18;i++){
  for(int j=0;j<5;j++){
   C shades[]={0x133458,0x185683,0x277eb4,0x4296c6,0x84cae0};
   auto a=tile(i,j),b=tile(i+1,j),c=tile(i+1,j+1),d=tile(i,j+1);
   q(a,b,c,d,shades[j]);
   if((i+j*2)%5==1)tri(a,b,d,0x4aa3bd);
   pipe(a,b,.34,steel,5);pipe(a,d,.29,coal,5);
   if(i%3==0)pipe(a,d,.65,0xcee1d0,6);
   if(j==2 && (i%3!=2))pipe(a+Z*.54f,b+Z*.54f,.27,wash,6);
  }
 }
 cyl(-3,-3,46,5,1.3,team);
 cyl(-3,-3,47.3,3,1.17,wash);
 globe(-3,-3,48,1.5,1.6,silver);
 for(int k=0;k<2;k++){
  float x=k?21.f:-18.f,y=k?-18.f:20.f;
  cyl(x,y,3.5,9,16,steel,-1,8);
  cyl(x,y,19.4,9.6,7,team,7,8);
  cyl(x,y,26.4,7,15,coal,-1,8);
  for(int i=0;i<3;i++){
   cyl(x,y,27.5f+4*i,7.2,2.6,teal,-1,8);
   cyl(x,y,28.3f+4*i,7.25,1.3,wash,-1,8);
  }
  for(int i=0;i<4;i++) {
   float a=i*pi/2;
   V p(x+7*cosf(a),y+7*sinf(a),25);
   pipe(p,p+Z*16,1.1,pewter,8);
  }
  cyl(x,y,40.3,8,4,hi,5,8);
  cyl(x,y,44.3,4.3,2,coal);
  mast(x,y,46.3,k?18:12);
 }
 for(int i=0;i<2;i++){
  Wall f={i?26.f:0,i?0:25.5f,bool(i)};
  f.panes(6,10,22,3.4,6);
  f.ribs(6,5,21,4,5,steel);
 }
 bunker(18,18,12,16,15,8,bluegray,hi);
 fan(18,18,21,4.8);
 box(5,27,3.6,10,7,6,steel);
 Wall door={5,30.5,0};door.bay(0,4,7,5);
}
void helipad(float x,float y,float z,float r){
 cyl(x,y,z,r+1,.7,coal,-1,12);
 cyl(x,y,z+.69f,r,.86,0x474e52,-1,12);
 cyl(x,y,z+1.55f,r*.76,.15,cream,-1,32);
 cyl(x,y,z+1.7f,r*.69,.18,0x4a4f51,-1,32);
 for(int i=0;i<12;i++){
   float a=i*pi/6;
   V p(x+r*cosf(a),y+r*sinf(a),z+1.85f);
   pipe(p+V(-.5,-.5),p+V(.5,.5),.54,i%3==0?beacon:flash);
 }
 for(int s:{1,-1})box(x+s*r*.245,y,z+1.88,r*.135,r*.86,.24,cream,0,.02);
 box(x,y,z+1.89,r*.54,r*.155,.22,cream,0,.02);
}
void airfield(){
 base(174);
 // Hardened landing circle with run-up lights and a functional-looking control cabin.
 helipad(8,8,3.68,30);
 bunker(-23,-22,3.55,25,25,8.2,steel,team);
 cyl(-23,-22,12.6,9,9,silver,8,8);
 cyl(-23,-22,21.6,8.7,6,team,14,8);
 cyl(-23,-22,27.6,14,1.7,coal,-1,8);
 for(bool i:{false,true}){
  Wall face={i?-12.f:-23.f,i?-23.f:-11.f,i};
  face.slab(0,28.6,16,6.2,1.35,coal);face.panes(0,29.5,14,4.6,4,.98);
 }
 cyl(-23,-22,29.2,12.8,5.6,teal,13,8);
 cyl(-23,-22,34.76,15,1.6,steel,-1,8);
 cyl(-23,-22,36.36,14,2,hi,11.8,8);
 mast(-27,-27,38.3,22);
 cyl(-23,-22,38.3,6,1.4,coal);
 globe(-23,-22,39.7,5.2,4.5,cream,true);
 bunker(-25,13,3.6,14,34,8,bluegray,team);
 for(int i=0;i<3;i++){
   box(-25,2+11*i,12.55,12,10,.44,hi);
   fan(-25,2+11*i,13,3.8);
 }
 for(int i=0;i<2;i++){
  float x=3+i*17;
  V p(x,-15,10.2f),t(0,-19,0);
  for(int j=0;j<2;j++)box(x,-18-12*j,3.6,12,4,3,coal,.75);
  tube(p,p+t,6.7,6.7,team);pipe(p,p-t*.04f,5.43,steel);
  for(float a:{.25f,.77f})tube(p+t*a,p+t*(a+.09),7.1,7.1,silver);
 }
 mast(32,-26,3.6,17,silver);
 for(int i=0;i<5;i++){
  tube({32.f+2*i,-26,19.f-i*.44f},{34.f+2*i,-26,18.56f-i*.44f},2-i*.24,1.72-i*.24,i%2==0?red:cream,8);
 }
 for(int j=0;j<7;j++)box(-7+j*6,38,3.74,3.43,1.13,.4,hazard);
 for(int s:{-1,1}){
  float x=-23+s*11;
  beaconPad(x,-10,12.59);
 }
 handrail(V(-35,-13,12.59),V(-35,-30,12.59),2.42,4);
 handrail(V(-32,0,12.34),V(-32,27,12.34),2.42,5);
 for(int i=0;i<3;i++){
  box(34,-10+2*i,3.71,6,1.18,.34,cream);
  box(28+2*i,33,3.71,1.18,6,.34,cream);
 }
 for(int i=0;i<4;i++){
  float a=i*pi/2;
  V u=V(cosf(a),sinf(a),0),v=u.cross(Z);
  V p=V(8,8,5.55)+u*26;
  tri(p-u*2.43f,p+u*1.7f+v*2.46f,p+u*1.7f-v*2.46f,hazard);
 }
 stores(-25,34,3.55);stores(-15,34,3.55);
}
void pier(float x,float y,float w,float d){
 box(x,y,.1,w,d,5.2,coal,1.8);
 box(x,y,4.8,w+1,d+1,1.9,steel,1);
 int count=max(1,int(d/4));
 for(int i=0;i<count;i++){
  float t=y-d/2+(i+.5)*d/count;
  box(x,t,6.6,w-.38,d/count-.22,.44,i%3==0?bluegray:pewter,0,.12);
 }
 for(int side:{-1,1}){
  float p=x+side*(w/2-1.25);
  box(p,y,7,1.3,d,.4,amber);
  for(int dir:{-1,1}){
   float a=y+dir*(d/2-2.54);
   cyl(p,a,0,2,8,coal,-1,10);
   cyl(p,a,8,1.54,1.07,silver,-1,10);
   cyl(p,a,9,1.85,.7,amber,-1,10);
  }
 }
}
void dock(){
 // Deep-water U-shaped berth with side loader and swinging lattice crane.
 pier(0,-25,78,28);pier(-29,14.5,19,51);pier(29,14.5,19,51);
 bunker(-8,-25,7,49,18,13,steel,team);
 Wall f={-8,-16,0};f.bay(0,7,20,11);
 for(int s:{-1,1}){
  f.vent(16*s,9,8,6,4);
  f.slab(16*s,16,7,2,1.1,hi);
 }
 for(int j=0;j<5;j++)box(-26+9*j,-25,20.9,8.5,15,.9,hi,.7);
 fan(-24,-25,22,4);mast(-15,-25,22,19);
 bunker(-29,-1,7.1,13,15,11,team,hi);
 Wall booth={-29,6.5,0};booth.panes(0,12,10,3.7,3);
 box(-29,15,7.1,12,9,7,ochre);
 box(-29,25,7.1,12,9,7,team);
 for(int j=0;j<4;j++)box(-33+j*2.7,25,14.1,.77,8,.4,hi);
 for(int s:{1,-1}){
  for(int i=0;i<4;i++){
   float x=s*39.2,y=-6+i*13;
   tube(V(x,y,3),V(x+s*1.4,y,3),3,3,black,12);
   tube(V(x+s*1.4,y,3),V(x+s*1.7,y,3),1.4,1.4,steel,12);
   cyl(s*33,y,7.1,1.6,2,coal,-1,8);
   cyl(s*33,y,9,1.9,.65,silver,-1,8);
  }
  Wall wall={s*29.f,40,false};wall.stripe(0,3,14,2.7);
 }
 // Hoist, travelling trolley, catches, safety lamp and cantilever.
 cyl(27,-21,7,10,6,coal,8,10);
 cyl(27,-21,13,7.8,10,team,5,10);
 cyl(27,-21,23,6.5,3,steel);
 bunker(27,-21,26,11.7,13,9,team,hi);
 Wall cabin={27,-14.5,0};cabin.panes(0,29,9,3.4,3);
 V tail(36,-29,32),head(-6,14,53),arm=head-tail;
 for(int s:{-1,1}){
  V offset=V(1,1,0)*s*1.4;
  for(int j=0;j<2;j++)pipe(tail+offset+Z*(j*4.6),head+offset+Z*(j*4.6),.93,amber,7);
  for(int j=0;j<10;j++){
   V p=tail+offset+arm*(j/10.f);
   pipe(p+Z*((j%2)*4.6),p+arm*.1+Z*((1-j%2)*4.6),.62,ochre,6);
  }
  pipe(V(27,-21,51),head+offset+Z*4.5,.37,black);
  pipe(head+offset,head+offset*.3f-Z*18,.39,coal);
  pipe(V(27,-21,51)+offset,V(27,-21,35)+offset,.74,amber);
  pipe(V(27,-21,51)+offset,tail+offset,.51,coal);
 }
 box(-6,14,34,4.6,4,3.7,amber);
 box(-6,14,51,6,5,7,amber,.45);
 globe(-6,14,59,1.2,1.3,beacon);
 bend({V(-6,14,34),V(-6,14,31),V(-8,14,31),V(-8,14,33)},.64,coal);
 stores(22,8,7.2);stores(22,16,7.2);
 handrail(V(-37,6,7),V(-37,31,7),3.64,6);
 handrail(V(36,0,7),V(36,31,7),3.64,6);
 for(int i=0;i<4;i++)box(29,25+2.69*i,7,11,1.2,.39,team);
}

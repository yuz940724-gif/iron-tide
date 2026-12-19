void silo(float x,float y,float z,float r,float h){
 cyl(x,y,z,r+1,3.3,coal);
 cyl(x,y,z+3,r,h-7,pewter);
 for(int i=0;i<12;i++){
  float a=pi*i/6;V p(x+r*cosf(a),y+r*sinf(a),z+3);
  pipe(p,p+Z*(h-7),.52,silver);
 }
 for(int i=1;i<=3;i++)cyl(x,y,z+h*(.19f*i),r+.68,1,steel);
 cyl(x,y,z+h*.5f,r+.73,h*.25f,team);
 cyl(x,y,z+h*.75f,r+.7,1.8,hi);
 cyl(x,y,z+h-4,r+1,1.5,coal);
 cyl(x,y,z+h-2.6,r+.89,2.9,team,r*.6);
 cyl(x,y,z+h,r*.49,1,silver);
 cyl(x,y,z+h+.99,r*.37,1.25,steel);
 cyl(x,y,z+h+2.2,r*.24,1,amber);
}
void refinery(){
 base(158);
 // Fractionating tower and ore tank bank, with gantry-linked loading hopper.
 silo(-21,-16,3.5,11,38);
 silo(6,-21,3.5,10,29);
 bunker(24,-7,3.6,16,41,16,steel,hi);
 stack(23,-15,20,5.8,33);
 stack(23,0,20,5,25);
 Wall edge={32,-5,true};
 edge.vent(-9,8,10,7,4);edge.vent(7,8,9,7,4);
 edge.stripe(1,15,24,1.6);
 for(int n=0;n<2;n++){
  float y=-11-4*n;
  bend({V(-21,y,23),V(-21,y,45),V(-18,y,48),V(-3,y,48),V(0,y,45),V(0,y,19)},1.43,n?steel:ochre);
  pipe(V(-12,y,48),V(-10,y,48),1.82,coal);
 }
 bunker(-21,9,3.6,19,24,15,silver,team);
 bunker(-21,8,19.1,15,16,7,steel,hi);
 Wall cabin={-21,16,false};cabin.panes(0,21,11,3,4);
 cabin.y=21;cabin.vent(0,7,11,8,4);
 mast(-26,8,27,22);
 fan(-20,8,27,3.7);
 // Deep transport passage, steel shutter, yellow safety striping.
 for(int side:{-1,1}){
  float x=6+side*16;
  box(x,16,3.6,6,28,22,coal,1);
  Wall strut={x,30,false};
  strut.slab(0,5,4,19,1.8,team);
  for(int j=0;j<3;j++)strut.slab(0,7+j*4,4,1.7,2,amber);
  strut.slab(0,20,3,.95,2,flash);
  box(x,16,20,7,30,4,hi,1);
  for(int j:{-1,1})box(6+side*10+j*1.5,18,3.7,.85,34,.4,amber);
 }
 box(6,4,3.6,28,4,19,black);
 Wall back={6,6,false};back.vent(0,6,20,12,5);
 box(6,16,21,41,29,4,steel,2);
 Wall stripe={6,30.5,false};stripe.stripe(0,22,30,2.6);
 arch(6,16,24.8,23,13,7,-6,ochre,2);
 box(6,16,31.7,37,26,2,coal,2);
 box(6,16,33.6,33,22,1,nut,2);
 // Granular ore mound on the open top.
 for(int i=0;i<108;i++) {
   float x=noise(i,42)*28.f, y=noise(45,i)*17.f;
   float h=3+max(0.f,4.5f-.25f*fabsf(x)-.4f*fabsf(y));
   cyl(6+x,16+y,33,2.6f,h*(.91+noise(i,17)*.45),i%4==1?hazard:i%4==0?0xffb321:i%4==2?0xf59a12:ochre,.5,5);
 }
 for(float y:{-7.f,-2.f}) {
   pipe(V(-30,y,17),V(-30,y,28),1.24,steel);
   pipe(V(-30,y,28),V(-24,y,28),1.24,steel);
 }
 for(int j:{-1,1}) {
  box(6,16+j*13,32,36,1.7,3.2,hi,1);
  box(6+j*18,16,32,1.7,25,3.2,team,1);
 }
 for(int i=0;i<6;i++)box(-27+i*2,25,3.6,1.5,6,1.3,steel);
 stores(-26,31,3.55);
 handrail(V(23,28,32),V(23,8,32),3.34,5);
 for(int i=0;i<2;i++){
  box(30.2,13+i*3.1,20.3,1,1.54,.66,silver);
  pipe(V(25,13+i*3.1,20),V(25,13+i*3.1,28),.49,ochre,6);
 }
 beaconPad(-9,29,23.87);
 beaconPad(21,29,23.87);
}
void quonset(float x,float y,float z,float r,float d){
 // Arched reinforced concrete shelter. Local +Y is the entrance.
 V o(x,y,z+r*.35f);
 box(x,y,z,r*2,d,r*.36f,steel);
 V f(0,d/2,0);
 for(int k=0;k<12;k++){
  float a=k*pi/12,b=(k+1)*pi/12;
  V u(cosf(a),0,sinf(a)),v(cosf(b),0,sinf(b));
  q(o+u*r-f,o+v*r-f,o+v*r+f,o+u*r+f,(k<4||k>7)?team:hi);
  tri(o+u*r+f,o+v*r+f,o+f,steel);
  for(int j=0;j<5;j++){
   V d0=o+f*(j*.49f-.98f);
   pipe(d0+u*r,d0+v*r,.75,j==4||j==0?pewter:shade,7);
  }
 }
 Wall face={x,y+d/2,false};face.panes(0,z+r*.75,r*1.15,2,4);
 face.slab(0,z,r*.7,r*.66,1,coal);
 face.slab(0,z,r*.56,r*.59,1.3,black);
 face.slab(0,z+r*.57,r*.5,.72,2,flash);
}
void chevron(Wall f,float u,float z,float span,float offset){
 for(int j:{-1,1})q(f.at(u,offset,z),f.at(u+j*span,offset,z-span*.48),f.at(u+j*span,offset,z-span*.48+1.72),f.at(u,offset,z+1.72),cream);
}
void bags(float x,float y,float z,int n){
 for(int j=0;j<2;j++)for(int k=0;k<n-j;k++)
   box(x+(k+j*.5f)*4,y,z+1.38f*j,4.3,3.27,1.8,k%3==2?0x9d8855:0xb49d6c,.62,.58);
}
void barracks(){
 base(126);
 quonset(-14,-7,4,10,32);
 quonset(11,-10,4,10,26);
 bunker(5,14,3.5,34,16,11,silver,team,1.1);
 Wall wall={5,22,false};wall.panes(-7,8,11,3,3);
 wall.vent(8,7,9,5,3);
 bunker(4,10,14.4,12,12,11,team,bluegray,1.4);
 for(int j=0;j<2;j++){
  Wall f={j?10.f:4.f,j?10.f:16.f,bool(j)};
  chevron(f,0,20,3.9,.38);chevron(f,0,17,3.9,.38);
 }
 banner(5,10,26,21);mast(-8,16,15,14);
 for(int j=0;j<2;j++){
  box(16.5,11+5*j,15.67,5.44,3,1.22,steel,.44);
  for(int i=0;i<3;i++)box(14.8f+i*1.7f,11+5*j,16.81,.56,1.9,.48,coal);
 }
 Wall upper={22,13,true};upper.panes(0,8,8,3,4);
 handrail(V(11,21,15.66),V(22,21,15.66),2.56,3);
 handrail(V(-11,21,15.66),V(-2,21,15.66),2.56,3);
 for(int i=0;i<3;i++)box(-16,11+i*1.3,3.68,7,1.3,1.36f-i*.4f,pewter);
 bags(-24,23,3.6,4);bags(3,26,3.6,5);
 stores(-24,16,3.65);stores(14,1,3.58);
 for(int s:{-1,1}) {
   float x=-12+5*s;
   cyl(x,25,3.55,.61,8,steel,-1,8);
   box(x,25,11,1.9,1.9,1.15,flash);
 }
}
void crane(float x,float y,float z,float h,float w){
 float top=z+h;
 for(int s:{-1,1}){
  float a=x+s*(w-6)/2;
  box(a,y,z,5.62,7.5,3,black,1.2);
  for(int t:{-1,1}){
   V low(a,y+4*t,z+2),high(a,y+1.5*t,top);
   pipe(low,high,1.35,ochre,6);
   pipe(low,low+(high-low)*.3,1.56,coal,6);
   pipe(low+(high-low)*.16,low+(high-low)*.25,1.72,amber,6);
  }
  box(a,y,top-1,4.3,6,3.5,amber,.72);
 }
 for(int s:{-1,1}){
  float b=y+s*1.8;
  for(int i=0;i<2;i++)box(x,b,top+4*i,w,1.43,1.5,amber);
  for(int i=0;i<10;i++){
   V p(x-w/2+w*i/10,b,top+4.0f*(i%2));
   pipe(p+Z*.7f,p+V(w/10,0,i%2?-3.3f:4.7f),.52,ochre,6);
  }
 }
 box(x+5,y,top,7,7,5.7,steel,.64);
 box(x+5,y,top+5.4,6,6,1.2,amber);
 for(int s:{-1,1})pipe({x+5+s,y,top},{x+5,y,top-6},.34,black);
 box(x+5,y,top-8,3.4,2.7,2,amber);
 bend({V(x+5,y,top-8),V(x+5,y,top-11),V(x+3,y,top-11),V(x+3,y,top-10)},.45,steel);
}
void factory(){
 base(172);
 // A deep assembly bay framed by two armoured wings.
 bunker(-1,-16,3.44,60,39,24,bluegray,team,3);
 for(int i=0;i<6;i++){
   float x=-26+i*10;
   box(x,-16,28.4,9.5,34,.95,hi,.9);
   for(int j=0;j<3;j++)box(x+2.1*j-2,-17,29.28,.42,31,.35,team);
 }
 for(int i:{-1,1}) {
  float x=-1+i*16;
  for(int j=0;j<4;j++){
   float o=x+1.5f*j;
   q(V(o,-26,29.85),V(o+1,-26,29.85),V(o+3,-23,29.85),V(o+2,-23,29.85),cream);
  }
  handrail(V(x+5,-34,28.46),V(x-5,-34,28.46),3.41,4);
 }
 handrail(V(28,-28,28.46),V(28,-3,28.46),3.41,6);
 box(-3,-16,29.5,9,27,2,coal,1);
 for(int j=0;j<5;j++)box(-3,-26+5*j,31.5,6,4,.46,teal);
 for(int s:{-1,1}){
   float x=-1+s*25;
   bunker(x,13,3.5,12,28,17,steel,team);
   box(x,13,21.3,11,26,1.8,hi);
   Wall wall={x,27,false};wall.vent(0,7,8,8,4);wall.stripe(0,16,8,1.9);
   box(-1+s*10,17,3.68,6,41,.62,black);
   for(int j=0;j<17;j++)box(-1+s*10,1+j*2.2,4.3,5.8,1.4,.5,bluegray);
   box(-1+s*15,18,3.78,1.5,38,.42,amber);
   fan(x,11,23,3.76);
 }
 Wall front={-1,3.5,false};front.bay(0,4,35,19);front.stripe(0,24,38,2.3);
 Wall right={29,-16,true};right.vent(-3,7,16,12,7);right.panes(0,21,24,3,8);
 stack(33,-30,4,4.6,35);
 stack(34,-16,4,3.7,28);
 bend({V(29,-5,18),V(35,-5,18),V(35,20,18),V(34,20,4)},1.45,silver);
 bunker(-26,-12,29.4,11,18,8,steel,team);
 Wall op={-26,-3,0};op.panes(0,32,8,3,3);
 fan(-26,-15,38,3.25);
 mast(-26,-6,38,17);
 crane(-1,27,4.5,21,42);
 for(int i:{-1,1}){
  float x=-1+25*i;
  box(x,18,23.13,8.5,1.7,.14,cream);
  box(x,20,23.13,8.5,.93,.14,bright);
  beaconPad(x-3,23,23.11);
 }
 stores(-35,26,3.56);stores(27,31,3.56);
}

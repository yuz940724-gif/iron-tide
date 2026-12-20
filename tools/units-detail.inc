// Geometry for close inspection only. Keep the original low-resolution
// sheets as the distant LOD, without baking small details into their pixels.
void glacis(bool heavy){
 double l=heavy?49:41,w=heavy?30:24,z=heavy?12:10.2;
 joint(0);
 for(double side:{-1.,1.}){
  // Inset towing links, armored access panels and fender catches.
  rod({.49*l,side*w*.22,4.9},{.52*l,side*w*.22,4.9},.71,iron,6);
  for(double u:{.145,.275}){
   double y=side*w*u;
   quad({l*.3,y-1,z-.67},{l*.465,y-1,z-2.49},{l*.465,y+1,z-2.49},{l*.3,y+1,z-.67},blue*.83);
   rod({l*.422,y-1,z-2.06},{l*.422,y+1,z-2.06},.21,steel,5);
  }
  for(int j=-2;j<=2;j++){
   double u=j*l*.163;
   slab(u,side*(w*.5+.89),heavy?7.45:6.46,1.25,.25,.5,silver);
  }
 }
 joint(1,-.5);
 if(heavy){
  for(double s:{-1.,1.}){
   for(int j=0;j<3;j++){
    slab(2.2+j*2.91,8.54*s,z+7.32,2.48,4.31,.36,s==1?dark:blue*.8);
    slab(2.6+j*2.91,8.54*s,z+7.67,.36,4.13,.14,steel);
   }
   rod({-11,12.5*s,z+7.3},{-3,12.5*s,z+7.3},.28,silver,5);
   for(double x:{-10.,-4.})cyl(x,12.5*s,z+5.9,.27,1.44,steel,5);
   slab(7,3.3*s,z+7.94,3.1,2.68,.46,iron);
   slab(7.91,3.3*s,z+8.35,1.22,2.23,.35,s<0?neon:hot);
  }
  louver(-10.4,0,z+9.46,3.4,6.5,4,steel);
  // Cupola fasteners and optics.
  for(int i=0;i<8;i++){
   double a=i*PI*.25;
   cyl(-3.2+2.68*cos(a),-2.68+2.68*sin(a),z+10.69,.22,.28,charcoal,5);
  }
 }else{
  for(double side:{-1.,1.}){
   rod({-5.31,side*7.78,z+6.31},{3.11,side*7.34,z+6.31},.22,silver,5);
   slab(-8,side*3.3,z+7.68,2.61,4.7,.49,dark);
   for(int j=-1;j<=1;j++) slab(-8,side*3.3+j*1.32,z+8.1,2.28,.55,.19,steel);
  }
  rod({4.98,-2.29,z+7.36},{7.8,-1.63,z+6.46},.22,white,5);
  rod({4.98,2.29,z+7.36},{7.8,1.63,z+6.46},.22,white,5);
 }
}

void airframe(bool interceptor){
 joint(0);
 double nozzle=interceptor?-29.6:-35.12;
 for(double side:{-1.,1.}){
  // Panel breaks follow the swept wing. Navigation lights sit on the tips.
  auto seam=[&](double x,double u,double y,double v,double z,C co,double r=.18){
   rod({x,u*side,z},{y,v*side,z},r,co,5);
  };
  if(interceptor){
   seam(-11.6,7,-11.4,23,8.27,iron);
   seam(-15.8,18,-2.1,18,8.2,dark);
   seam(-13.4,23,-8.9,23,8.43,steel);
   seam(-9.1,10.5,-12.,17.5,8.39,silver);
   along(-10.,side*24.8,8.44,1.91,.56,side>0?rgb(0x28ef95):hot,6);
   for(int i=0;i<4;i++)slab(-13.-i*1.51,side*4.19,11.45,.62,2.88,.4,charcoal);
   rod({8.4,0,18.03},{8.4,side*3.74,15.21},.3,iron,5);
   rod({14.6,side*2.15,16.6},{18.2,side*1.14,14.66},.18,pale,5);
  }else{
   seam(-25.1,13,-27.6,29.5,8.06,iron,.26);
   seam(-26.4,24,-9.8,24,8.19,dark);
   seam(-20.8,14,-18.6,22.1,8.31,dark,.28);
   seam(-14.,15.,-17.3,21.7,8.31,light);
   seam(-18.,18.,-7.83,18.,8.03,dark);
   along(-24.31,side*36.,8.17,2.18,.65,side>0?rgb(0x28ef95):hot,6);
   for(int i=0;i<5;i++)slab(-18.-i*1.56,side*7.62,12.14,.72,4.3,1.21,iron);
   rod({14.,0,16.96},{14.,side*3.87,14.84},.37,steel,5);
   rod({17,side*2.34,16.29},{22,side*1.59,12.88},.24,neon,5);
  }
 }
 for(double cy:interceptor?vector<double>{0}:vector<double>{-7.3,7.3}){
  for(int k=0;k<12;k++){
   double a=k*PI/6,y=cos(a),z=sin(a),r=interceptor?3.76:3.18,h=interceptor?7.5:8.;
   rod({nozzle,cy+r*y,h+r*z},{nozzle+2.92,cy+(r+.82)*y,h+(r+.82)*z},.21,steel,5);
  }
 }
 if(interceptor)louver(-14.,0,13.84,7.5,3.46,6,steel);
 else louver(-16.,0,13.07,9.,5.,7,steel);
}

void deckFittings(bool large){
 const double n=large?62.2:51.,w=large?15.62:12.2,h=large?9.1:7.7;
 joint(0);
 for(double side:{-1.,1.}){
  // Boot stripe at the waterline, raised bollards and a chain to the windlass.
  Path edge{{-n,.61*w*side,0},{-n*.88,.79*w*side,0},{-.63*n,.844*w*side,0},
            {.46*n,.844*w*side,0},{.78*n,.6*w*side,0},{n,.06*w*side,0}};
  for(int i=1;i<edge.size();i++){
   auto a=edge[i-1],b=edge[i];auto lift=[](V p){return V{p.x,p.y*1.032,1.13};};
   quad(a,b,lift(b),lift(a),rgb(0x992e22));
  }
  rod({n*.74,side*.36*w,h+.64},{n*.85,side*1.46,h+.64},.36,charcoal,6);
  for(double x:{-.84,-.35,.33,.69}){
   double y=side*w*(abs(x)<.6?.82:.59);
   cyl(x*n,y,h+.38,1,1.08,charcoal,6);
   cyl(x*n,y,h+1.42,1.27,.37,steel,6);
  }
  // Lifebuoys, dark glass eyebrow above the bridge and service steps.
  double x=large?9.71:11.91,y=side*(w*.61+1.17),z=h+5.91+(large?7.2:5.64);
  slab(x+1.21,y,z+4.85,8.94,.42,.67,charcoal);
  for(int i=0;i<8;i++){
   auto v=[&](double a){return V{x-2.+cos(a)*1.38,y,z+3.6+sin(a)*1.38};};
   rod(v(i*PI/4),v((i+1)*PI/4),.46,i%2?hot:white,5);
  }
  for(int i=0;i<4;i++)slab(-n*.487,side*(w*.81+.23),h+1.3+i*1.27,2.81,.76,.28,silver);
  for(int i=0;i<4;i++)slab(-n*.943,side*(1.23+i*2.1),h+.42,1.4,1.32,.11,white);
 }
 if(large){
  for(int j=0;j<3;j++)for(int i=-1;i<=1;i++){
   double x=-26+j*5.91,y=i*5.75,z=h+11.21;
   cyl(x,y,z,1.1,.31,iron,8);
   slab(x,y,z+.25,1.32,.3,.14,silver);
  }
 }
}
void finishUnit(const string& name){
 if(name=="tank"||name=="heavy")glacis(name=="heavy");
 if(name=="fighter"||name=="jet")airframe(name=="fighter");
 if(name=="ship"||name=="frigate")deckFittings(name=="ship");
}

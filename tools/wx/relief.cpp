// Static lighting pass for Iron Tide. Input contains no painted backdrop.
// All dimensions (including z) are in the simulation's ground units.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <vector>
namespace {
using namespace std;
constexpr int W=2880,H=3456,N=W*H,nx=180,ny=216,n=nx*ny;
constexpr float step=2.5f;
struct RGBA { uint8_t r,g,b,a; };
struct C {
    float r,g,b;
    C operator+(C q) const {return {r+q.r,g+q.g,b+q.b};}
    C operator*(float t) const {return {r*t,g*t,b*t};}
};
using Field=vector<float>;
int theme;
unsigned char cells[n],plants[n],roads[N];
Field ridgeRoom(n),gorgeRoom(n),high(n),deep(n),beach(n),forest(n),path(N),lane(N),alt(N),shade(N),soil(N);
vector<RGBA> out(N);
inline float sat(float a){return clamp(a,0.f,1.f);}
inline float lerp(float a,float b,float t){return a+(b-a)*t;}
inline C blend(C a,C b,float t){return a*(1-t)+b*t;}
inline float smooth(float a,float b,float t){float s=sat((t-a)/(b-a));return s*s*(3-2*s);}
inline float sq(float x){return x*x;}
inline float hash(int x,int y){
    uint32_t h=uint32_t(x)*0x9e3779b9u+uint32_t(y)*0xd1b54a35u+uint32_t(theme+37)*0x6c8e9cf5u;
    h=(h^(h>>16))*0x7feb352du;
    h=(h^(h>>15))*0x846ca68bu;
    return int32_t(h^(h>>16))*(1.f/2147483648.f);
}
// Rotated, non-periodic terrain octaves. Vary directions to avoid aligned grids.
inline float f(float x,float y,float span){
    float u=(.8f*x-.6f*y)/span,v=(.6f*x+.8f*y)/span;
    int i=floorf(u),j=floorf(v);u-=i;v-=j;
    u=u*u*(3-2*u);v=v*v*(3-2*v);
    return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v);
}
inline float ridge(float a){return .52f-abs(a);}
inline float cap(float a,float b){return min(a,b)-sq(max(0.f,18.f-abs(a-b)))/72.f;}
inline int at(int x,int y){return clamp(x,0,W-1)+W*clamp(y,0,H-1);}
inline float sample(const Field& v,float x,float y){
    x=clamp(x/40-.5f,0.f,nx-1.001f);y=clamp(y/40-.5f,0.f,ny-1.001f);
    int a=int(x)+int(y)*nx; x-=int(x);y-=int(y);
    return lerp(lerp(v[a],v[a+1],x),lerp(v[a+nx],v[a+nx+1],x),y);
}
// 5x5 chamfer stencil. The walkable envelope stays on the original 40-unit
// grid, but the breaks in the rock have a continuous, wind-eroded profile.
void distance(Field &d,int w,int h,float cell) {
    for(int s:{1,-1}) for(int j=0;j<h;j++) for(int k=0;k<w;k++){
        int i=s==1?j*w+k:w*h-1-(j*w+k);
        float a=d[i]; if(!a)continue;
        if(k)a=min(a,d[i-s]+cell);
        if(j){
            a=min(a,d[i-w*s]+cell);
            if(k)a=min(a,d[i-(w+1)*s]+cell*1.4142f);
            if(k+1<w)a=min(a,d[i-(w-1)*s]+cell*1.4142f);
            if(k>1)a=min(a,d[i-(w+2)*s]+cell*2.2361f);
            if(k+2<w)a=min(a,d[i-(w-2)*s]+cell*2.2361f);
            if(j>1){
                if(k)a=min(a,d[i-(2*w+1)*s]+cell*2.2361f);
                if(k+1<w)a=min(a,d[i-(2*w-1)*s]+cell*2.2361f);
            }
        }
        d[i]=a;
    }
}
void mask(Field& v,const unsigned char* map,char code){
    Field other(n);
    for(int i=0;i<n;i++){
        v[i]=map[i]==code?1e4f:0;
        other[i]=map[i]==code?0:1e4f;
    }
    distance(v,nx,ny,40);distance(other,nx,ny,40);
    for(int i=0;i<n;i++)v[i]=v[i]-other[i]+(v[i]? -20:20);
}
// Distance to an asymmetric visibility cone. Leave room for open ground
// uphill of a peak and downhill of a ravine. A nearest-pixel clamp would
// extend a single cliff error along its whole column.
void clearance(Field& room,char kind,int dir) {
    vector<int> borders;
    for(int i=0;i<n;i++){
        if(cells[i]==kind)continue;
        if((i%nx&&cells[i-1]==kind)||(i%nx<nx-1&&cells[i+1]==kind)||
           (i>=nx&&cells[i-nx]==kind)||(i<n-nx&&cells[i+nx]==kind))borders.push_back(i);
    }
    for(int i=0;i<n;i++){
        if(cells[i]!=kind)continue;
        int y=i/nx,x=i%nx;
        float limit=sq((dir>0?y+.5f:ny-y-.5f)*.372f);
        for(int j:borders){
            float u=abs(x-j%nx),v=(y-j/nx)*dir;
            limit=min(limit,sq(max(0.f,u-.5f)*1.42f)+sq(max(0.f,abs(v)-.5f)*(v<0?1.74f:.398f)));
        }
        room[i]=sqrtf(limit)*40;
    }
}
void terrain(){
    clearance(ridgeRoom,'#',1);clearance(gorgeRoom,'~',-1);
    mask(high,cells,'#');mask(deep,cells,'~');mask(beach,cells,'=');mask(forest,plants,'2');
    for(int i=0;i<N;i++){
        path[i]=roads[i]>190?0:1e4f;
        lane[i]=roads[i]>0&&roads[i]<=190?0:1e4f;
    }
    distance(path,W,H,step); distance(lane,W,H,step);
    for(int j=0;j<H;j++)for(int i=0;i<W;i++){
        int k=i+W*j;
        float x=i*step,y=j*step;
        float a=f(x,y,320),b=f(y,-x,141),c=f(x,y,49),d=f(-y,x,23),e=f(y,x,9);
        float rx=x+11*c+6*d+2*e+8*b;
        float ry=y+13*f(y,x,60)+7*f(x,-y,24)+3*f(x,y,10)+9*f(x,y,86);
        float r=sample(high,rx,ry), v=sample(deep,rx,ry);
        float wet=sample(beach,rx,ry);
        float road=min(path[k],lane[k]);
        float dry=smooth(5,-90,wet);
        float edge=smooth(0,230,min(y,H*step-y));
        float skirt=smooth(-340,55,r);
        float rim=smooth(-18,72,r), gorge=smooth(-15,53,v);
        float plain=(3+8*a+3.3f*b+1.7f*c)*(theme==1?.53f:1);
        float base=plain+skirt*(28+7*a+3*b)+smooth(-220,1,v)*(13+5*b);
        base*=.44f+.56f*smooth(8,124,road);
        // Long spurs split into rock ribs, then talus, then loose scree.
        float u=x+60*b+11*c+3*d+1.2f*e,w=y+53*a+21*f(y,x,108)+6*f(y,x,38)+1.7f*d;
        float spine=ridge(f(u,w,550))*.64f+ridge(f(w,-u,285))*.49f+ridge(f(u,w,109))*.25f;
        float rock=ridge(f(w,-u,53))*.29f+ridge(f(u,w,24))*.115f+ridge(f(w,u,11))*.049f;
        float stone=max(0.f,r);
        float z=0;
        if(theme==1){
            // Carved sandstone: ledges on the rim and a dry cut below the plain.
            float t=r+11*b+7*c+2*d;
            z=47*smooth(2,29,t)+44*smooth(29,87,t)+55*smooth(93,126,t)+
              43*smooth(155,182,t)+min(stone,420.f)*.12f;
            z+=rim*(a*20+5*c+rock*50+3*e);
            float g=v+12*b+6*c;
            z-=51*smooth(0,27,g)+46*smooth(32,59,g)+42*smooth(64,106,g)+
               gorge*(23+f(x,y,116)*12+36*rock);
        }else{
            float size=theme==2?1.18f:1;
            float shoulder=stone/(1+stone*.0018f);
            z=size*(shoulder*(.62f+.55f*spine+.22f*a)+rim*(25+9*b+7*c+6*d+2*e)+
                smooth(0,165,r)*(46*spine+85*rock)+min(1.f,stone/450.f)*spine*84);
            z=max(0.f,z)/(1+max(0.f,z-375)*.00094f);
        }
        // Keep each open lane visible from the south even at maximum tilt.
        const float room=sample(z>=0?ridgeRoom:gorgeRoom,x,y);
        const float worn=.64f+.26f*a+.15f*b+.071f*c+.024f*d+.009f*e;
        const float limit=room*clamp(worn*.63f+(theme==1?.48f:.32f),.37f,.975f)
            +(7.3f*ridge(c)+4*rock+2*d+3*e)*smooth(0,65,room);
        const float form=abs(z)*(theme==1?.83f:1);
        z=copysignf(max(0.f,cap(form,limit)),z)*smooth(19,78,road);
        float loose=d+e*.55f+hash(i,j)*.23f;
        float h=base+z+loose*(.26f+1.36f*max(rim,gorge));
        float coast=wet>=0?0:smooth(4,95,-wet)*(theme==2?9:4);
        h=(h*dry+coast)*edge;
        if(wet>=0)h=0;
        if(theme==1&&v>0)h-=smooth(0,68,v)*min(11.f,room*.13f);
        alt[k]=h;
        soil[k]=wet>=0?-1:sat(max(max(smooth(-28,80,r),smooth(-20,40,v)),smooth(-50,0,wet))+.12f*loose);
    }
    // A small, continuous weathering term cuts irregular rock faces into
    // the envelope near narrow hill paths without tilting their roadbeds.
    // At the closest zoom, y_screen = 0.5*y - z. Bound the projected
    // silhouettes against the actual open cells, including grid corners.
    // Folds between the two sides of a cliff are still free to self-occlude.
    const auto passable=[](int x,int y){
        if(y<=4||y>=H-4)return true;
        for(int i:{-4,4})for(int j:{-4,4}){
            char c=cells[clamp(x+i,0,W-1)/16+clamp(y+j,0,H-1)/16*nx];
            if(c!='#'&&c!='~')return true;
        }
        return false;
    };
    for(int x=0;x<W;x++){
        float up=0,dn=0;
        for(int y=0;y<H;y++){
            int k=x+y*W;
            float h=soil[k]<0?0:alt[k];
            if(h>up-4&&!passable(x,y))h=cap(h,up-1.8f+f(x,y,24)*1.75f);
            h=min(h,up);
            alt[k]=h;
            if(passable(x,y))up=h;
            up+=step*.43f;
        }
        for(int y=H-1;y>=0;y--){
            int k=x+y*W;
            alt[k]=max(dn,alt[k]);
            if(passable(x,y))dn=alt[k];
            dn-=step*.43f;
        }
    }
    // Directional shadow sweep, from the southwest. Track the visible
    // horizon rather than darkening every pixel with a north-facing normal.
    for(int j=H-1;j>=0;j--)for(int i=0;i<W;i++){
        int k=i+W*j;
        float horizon=i&&j<H-1?lerp(shade[k-1],shade[k-1+W],.095f)-step*.78f:alt[k];
        shade[k]=max(horizon,alt[k]);
    }
}
inline uint8_t channel(float c){return uint8_t(clamp(int(c+.5f),0,255));}
void paint(int i,int j){
    int k=i+W*j;
    float x=i*step,y=j*step,z=alt[k];
    float a=f(x,y,585),b=f(y,-x,167),c=f(x,y,61),d=f(-y,x,23),e=f(y,x,9);
    float grit=.53f*e+.47f*f(x,y,5)+.44f*hash(i,j);
    float warm=a*.55f+b*.34f+c*.18f+d*.17f+grit*.09f;
    float crag=.45f*c+.28f*d+.42f*grit;
    float shore=sample(beach,x,y);
    float shadow=smooth(0,13,shade[k]-z),sky=1-shadow;
    C col;
    if(soil[k]<0){
        float sea=smooth(0,415,shore+52*b+15*d);
        float shoal=smooth(125,0,shore+26*d+18*e+25*c);
        float ripples=f(x+8*e,y*5+45*c,32)*.52f+f(x,y*4+e*8,14)*.3f+grit*.29f;
        col=blend({26,105,126},{13,44,72},sea);
        col=blend(col,{86,174,174},shoal*.8f);
        float foam=smooth(42,4,shore+22*grit+18*c+11*d);
        col=blend(col,{221,246,246},sat(foam*(.55f+.61f*ripples)+smooth(.5f,.84f,ripples)*.28f));
        col=col*(1+.17f*ripples+.09f*b+.09f*c-.31f*shadow);
    }else{
        float dx=(alt[at(i+1,j)]-alt[at(i-1,j)])/(2*step);
        float dy=(alt[at(i,j+1)]-alt[at(i,j-1)])/(2*step);
        float gx=(alt[at(i+5,j)]-alt[at(i-5,j)])/(10*step);
        float gy=(alt[at(i,j+5)]-alt[at(i,j-5)])/(10*step);
        float slope=sqrtf(sq(dx)+sq(dy)),broad=sqrtf(sq(gx)+sq(gy));
        auto light=[](float dx,float dy){return sat((dx-.095f*dy+.78f)/sqrtf(1.617425f*(1+dx*dx+dy*dy)));};
        float lit=lerp(light(dx,dy),light(gx,gy),.31f);
        float cavity=0;
        for(int r:{2,7,23,62})
            cavity+=(4*z-alt[at(i-r,j)]-alt[at(i+r,j)]-alt[at(i,j-r)]-alt[at(i,j+r)])/(4*r*step);
        cavity=clamp(cavity,-1.32f,1.1f);
        float cliff=sat(soil[k]*.91f+.50f*smooth(.12f,.58f,broad*.68f+slope*.32f)+crag*.25f-.07f);
        float wall=smooth(.22f,1.05f,.62f*broad+.38f*slope-crag*.24f);
        float patina=.33f*f(x,y,105)+.25f*f(y,-x,36)+.36f*grit;
        float scar=z+c*5+b*16+grit*1.91f;
        float strata=sinf(scar*.46f)+.51f*sinf(scar*.97f+.2f*d);
        float seam=smooth(.72f,1.4f,-strata);
        float scrub=smooth(87,-28,-sample(forest,x,y)-15*d-26*c-17*grit);
        C loam,stone,track;
        if(theme==0){
            loam=blend({52,86,44},{141,146,65},smooth(-.75f,.62f,warm));
            loam=blend(loam,{48,74,45},.65f*scrub);
            loam=blend(loam,{174,145,77},.78f*smooth(.32f,.87f,c*.39f+d*.16f+b*.24f+warm*.59f+grit*.17f));
            stone=blend({71,73,70},{161,151,127},sat(.47f+patina+.19f*strata));
            float moss=smooth(1,.21f,wall+z*.0016f-.4f*crag);
            stone=blend(stone,blend({55,83,49},{145,137,79},sat(.44f+warm)),moss*.84f);
            stone=blend(stone,{192,189,168},smooth(365,510,z+65*crag)*smooth(.8f,.13f,wall));
            track={176,136,84};
        }else if(theme==1){
            float salt=smooth(1910,1230,hypotf(x-4600,(y-3760)*.87f)+b*303+c*97+d*44+grit*13);
            loam=blend({153,77,42},{226,167,104},sat(.52f+warm));
            loam=blend(loam,{221,208,178},salt*.94f);
            float veins=.055f*strata-.14f*seam;
            stone=blend({118,48,32},{221,132,72},sat(.54f+.34f*patina+.14f*b+.18f*strata+z*.0006f));
            stone=stone*(1+veins);
            stone=blend(stone,{243,175,110},smooth(.38f,.07f,wall+.18f*crag)*smooth(-12,44,z)*.71f);
            stone=blend(stone,{61,36,36},smooth(12,-78,z)*.8f);
            track=blend({223,145,80},{181,123,79},salt*.64f);
        }else{
            loam=blend({173,198,215},{235,239,240},sat(.61f+warm*.54f));
            loam=blend(loam,{121,144,159},scrub*.41f);
            stone=blend({46,60,78},{118,129,131},sat(.40f+patina+.065f*strata));
            float snow=smooth(1.33f,.25f,broad*.65f+slope*.35f+crag*.75f-.2f*c-z*.00077f);
            stone=blend(stone,{219,229,235},snow);
            track={141,153,160};
        }
        if(shore>-147){
            loam=blend(loam,theme==2?C{88,104,117}:C{167,151,99},smooth(-115,0,shore+c*22+d*18+grit*24));
            if(shore>-30)loam=loam*(1-.22f*smooth(-32,1,shore));
        }
        float side=lane[k]<path[k];
        float width=side?24:43;
        float radius=min(path[k],lane[k])+d*1.3f+grit*1.1f;
        float l=radius/width;
        float road=smooth(1.26f,.77f,l+.16f*grit+.12f*c);
        float rut=0;
        for(float trackLine:{.34f,.78f}){
            float offset=(l-trackLine)*width;
            rut+=.185f*smooth(4,.7f,abs(offset))-.083f*smooth(2,0,abs(offset-3));
        }
        if(side)rut*=.63f;
        float patch=sat(.77f+.25f*c+.14f*b+.15f*grit-.15f*side);
        loam=blend(loam,track*(1-rut+.054f*grit+.061f*d),road*patch);
        cliff*=1-road*.98f;
        float fine=theme==2?.54f:1;
        loam=loam*(1+fine*(.068f*grit+.036f*e+.035f*c+.055f*d));
        stone=stone*(1+(.065f*crag+.073f*grit-seam*.062f));
        col=blend(loam,stone,cliff);
        // Cold indirect sky, warm angled light and crevice occlusion.
        float low=lerp(.74f,.49f,smooth(0,.85f,slope+.48f*cliff));
        float diffuse=lerp(low,1.38f,lit)*(.64f+.36f*sky);
        diffuse=lerp(diffuse,1+(lit-.62f)*.65f,.72f*(1-cliff)*sky);
        float ao=1+cavity*.24f;
        float contrast=theme==2?.90f:.98f;
        float ambient=(1-lit*sky)*(.65f+.35f*ao);
        col=col*(max(.18f,diffuse*ao)*contrast)+C{6,14,23}*ambient;
        if(theme==2)col=col+C{3,9,16}*ambient;
        if(theme==1)col=col+C{9,1,0}*ambient;
    }
    out[k]={channel(col.r),channel(col.g),channel(col.b),255};
}
}
int main(int argc,char**argv){
    using namespace std;
    if(argc!=2)return 1;
    theme=atoi(argv[1]);
    if(fread(cells,1,n,stdin)!=n||fread(plants,1,n,stdin)!=n||fread(roads,1,N,stdin)!=N)return 2;
    terrain();
    for(int j=0;j<H;j++)for(int i=0;i<W;i++)paint(i,j);
    fwrite(out.data(),sizeof(RGBA),N,stdout);
    for(int y=0;y<=H;y+=4)for(int x=0;x<=W;x+=4){
        int i=at(x,y),q=clamp(int(roundf(alt[i]*4))+1024,0,4095);
        // Twelve height bits (quarter-unit resolution), then the material.
        RGBA v{uint8_t(q>>4),uint8_t(q&15),uint8_t(soil[i]<0?0:1+roundf(soil[i]*254)),255};
        fwrite(&v,sizeof(v),1,stdout);
    }
    return 0;
}

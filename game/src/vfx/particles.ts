import * as T from 'three/webgpu';
import { Rng } from 'kiln-engine';
import type { Vec3,WorldApi } from '../shared/contracts';
import { Brush,type BrushId } from './brushes';
import type { Sheets } from './sheets';

const V=()=>new T.Vector3();
export const cyan=new T.Vector3(.021,.651,1.018);
export const blueWhite=new T.Vector3(.55,.946,1.18);
export const rust=new T.Vector3(1,.187,.019);
export const fire=new T.Vector3(1,.376,.046);
export const signalRed=new T.Vector3(1,.031,.042);
export const rose=new T.Vector3(.991,.031,.243);
export const amber=new T.Vector3(1,.688,.219);
export const ivory=new T.Vector3(.847,.818,.682);
export const violet=new T.Vector3(.432,.121,1);
export const cold=new T.Vector3(.114,.178,.297);
export const carbon=new T.Vector3(.035,.024,.051);
export const up=new T.Vector3(0,1,0);
export const fwd=new T.Vector3(0,0,-1);
export const across=new T.Vector3(1,0,0);
const origin=new T.Vector3();

interface Profile {
  style:BrushId;
  // lifetime, initial speed, physical radius, luminous power
  lifetime:[number,number];speed:[number,number];radius:[number,number];power:[number,number];
  gravity:number;drag:number;scatter:number;stretch:number;bounce:number;
  buoyancy?:number;grow?:number;stick?:boolean;floor?:boolean;drift?:number;
}
/** Width is a radius in metres, not a pixel size. The only screen-space
 * supplement is a minimum projected radius for subpixel incandescent dust. */
export const kinds={
  hot:{style:Brush.Needle,lifetime:[.119,.549],speed:[3.7,17.4],radius:[.0018,.0097],power:[1.5,5.5],
    gravity:18.76,drag:2.156,scatter:.924,stretch:.016,bounce:.411},
  spray:{style:Brush.Needle,lifetime:[.108,.321],speed:[1.4,7.647],radius:[.0018,.0059],power:[1.278,3.84],
    gravity:11.74,drag:2.767,scatter:.541,stretch:.021,bounce:0},
  shower:{style:Brush.Needle,lifetime:[.3,1.2],speed:[.85,3.52],radius:[.0024,.0081],power:[1.94,4.41],
    gravity:12.75,drag:.713,scatter:1.117,stretch:.021,bounce:.463},
  fleck:{style:Brush.Glint,lifetime:[.057,.318],speed:[1.3,9.9],radius:[.009,.043],power:[1.027,3.49],
    gravity:6.1,drag:3.776,scatter:1.132,stretch:0,bounce:0},
  ember:{style:Brush.Coal,lifetime:[.58,1.743],speed:[.46,3.71],radius:[.0048,.0191],power:[.71,2.73],
    gravity:2.11,drag:1.747,scatter:1.36,stretch:0,bounce:0,buoyancy:1.64,drift:.641},
  slag:{style:Brush.Blob,lifetime:[.187,.752],speed:[1.14,6.284],radius:[.004,.0189],power:[1.19,3.03],
    gravity:15.116,drag:.736,scatter:1.343,stretch:0,bounce:.304},
  tile:{style:Brush.Ceramic,lifetime:[.438,1.183],speed:[1.11,7.27],radius:[.0064,.0364],power:[.627,1.11],
    gravity:21.96,drag:1.096,scatter:1.41,stretch:0,bounce:.331},
  glass:{style:Brush.Shard,lifetime:[.431,1.43],speed:[1.739,8.766],radius:[.009,.0521],power:[.624,1.185],
    gravity:18.433,drag:1.563,scatter:1.364,stretch:0,bounce:.394},
  ash:{style:Brush.Ash,lifetime:[.336,.852],speed:[.937,4.282],radius:[.0021,.0185],power:[.628,.912],
    gravity:10.3,drag:2.26,scatter:1.631,stretch:0,bounce:.188},
  coolant:{style:Brush.Drop,lifetime:[.273,.801],speed:[1.19,8.457],radius:[.0024,.0119],power:[.783,1.308],
    gravity:16.17,drag:1.66,scatter:.747,stretch:.0034,bounce:0,stick:true},
  oil:{style:Brush.Oil,lifetime:[.457,.996],speed:[1.374,6.711],radius:[.0031,.0164],power:[.861,1.012],
    gravity:19.31,drag:1.61,scatter:.951,stretch:.0031,bounce:0,stick:true},
  water:{style:Brush.Drop,lifetime:[.132,.481],speed:[.721,4.45],radius:[.0026,.0097],power:[.47,.936],
    gravity:19.703,drag:1.787,scatter:1.723,stretch:.0026,bounce:0},
  rain:{style:Brush.Drop,lifetime:[.43,1.13],speed:[5.6,12.86],radius:[.0024,.0045],power:[.143,.413],
    gravity:8.3,drag:.083,scatter:.062,stretch:.00081,bounce:0,stick:true},
  drop:{style:Brush.Drop,lifetime:[.47,1.59],speed:[.97,2.78],radius:[.006,.012],power:[.474,.997],
    gravity:16.64,drag:.111,scatter:.169,stretch:.0081,bounce:0,stick:true},
  smoke:{style:Brush.Cloud,lifetime:[.271,.893],speed:[.39,1.483],radius:[.042,.113],power:[.315,.638],
    gravity:0,drag:1.781,scatter:1.9,stretch:0,bounce:0,buoyancy:1.158,grow:2.483,drift:.793,floor:false},
  steam:{style:Brush.Vent,lifetime:[.93,2.343],speed:[.33,1.43],radius:[.118,.32],power:[.183,.417],
    gravity:0,drag:.948,scatter:.284,stretch:0,bounce:0,buoyancy:.761,grow:2.487,drift:.337,floor:false},
  fog:{style:Brush.Cloud,lifetime:[.261,.68],speed:[.34,2.811],radius:[.042,.166],power:[.174,.319],
    gravity:0,drag:1.745,scatter:.982,stretch:0,bounce:0,buoyancy:.37,grow:2.318,drift:.603,floor:false},
} as const satisfies Record<string,Profile>;
export type Kind=keyof typeof kinds;

/** Dense live prefix with swap removal. A handle refers to the parent
 * burst generation, not an array position, so a late stop never kills an
 * unrelated particle after a slot has been recycled. */
class Mote {
  readonly p=V();readonly previous=V();readonly motion=V();readonly color=V();
  lifetime=0;age=0;size=0;seed=0;power=0;turn=0;angle=0;floor=-Infinity;ticket=0;
  profile:Profile=kinds.hot;
  style:BrushId=Brush.Needle;
  kind:Kind='hot';
  touches=0;
}
export class Spray {
  readonly pile:Mote[];
  live=0;peak=0;dropped=0;launched=0;wet=0;rebounds=0;
  private readonly dir=V();private readonly x=V();private readonly y=V();
  private readonly root=V();private readonly head=V();private readonly tail=V();
  private readonly shade=V();
  private readonly axis=V();
  private readonly tangent=V();
  constructor(readonly world:WorldApi,readonly dice:Rng,readonly capacity=7296) {
    this.pile=Array.from({length:capacity},()=>new Mote());
  }
  cast(kind:Kind,count:number,ticket:number,position:Vec3,direction:Vec3,color:Vec3,
       scale=1,gain=1,velocity:Vec3=origin,along:Vec3=origin,breadth=0):void {
    const cfg:Profile=kinds[kind];
    if (count<=0 || scale<=0 || gain<=0) return;
    const rng=this.dice;
    const n=this.dir.copy(direction);
    if (n.lengthSq()<.000001) n.copy(up);else n.normalize();
    this.x.crossVectors(n,Math.abs(n.y)>.873?across:up).normalize();
    this.y.crossVectors(n,this.x).normalize();
    if (this.live+count>this.capacity) {
      this.dropped+=this.live+count-this.capacity;
      count=this.capacity-this.live;
    }
    const speedScale=Math.sqrt(scale);
    const base=this.root.copy(position);
    const ground=cfg.floor===false?null:this.world.groundHeight(base.x,base.z,base.y+.291);
    for (let i=0;i<count;i++) {
      const a=this.pile[this.live++];
      a.profile=cfg;a.kind=kind;a.style=cfg.style;a.ticket=ticket;a.touches=0;
      const phi=rng.range(0,Math.PI*2);
      const cone=cfg.scatter*Math.sqrt(rng.next());
      const vx=Math.cos(phi)*cone,vy=Math.sin(phi)*cone;
      const speed=rng.range(cfg.speed[0],cfg.speed[1])*speedScale;
      a.motion.copy(n).multiplyScalar(1-.49*cone*cone+rng.range(-.212,.201))
        .addScaledVector(this.x,vx).addScaledVector(this.y,vy).normalize()
        .multiplyScalar(speed).add(velocity);
      const offset=kind==='rain'?scale*.233:Math.min(.14,scale*.031);
      a.p.copy(base).addScaledVector(this.x,offset*vx).addScaledVector(this.y,offset*vy);
      if (breadth>0) a.p.addScaledVector(along,rng.range(-breadth,breadth));
      if (kind==='rain') a.p.addScaledVector(this.y,rng.range(-.117,.117)*scale);
      a.previous.copy(a.p);
      a.color.copy(color).multiplyScalar(rng.range(.813,1.23));
      a.seed=rng.next();
      a.angle=phi;
      a.turn=rng.sign()*(cfg.style===Brush.Cloud||cfg.style===Brush.Vent?rng.range(.036,.87):rng.range(4.87,17.92));
      a.age=0;
      a.lifetime=rng.range(cfg.lifetime[0],cfg.lifetime[1]);
      a.size=rng.range(cfg.radius[0],cfg.radius[1])*scale;
      a.power=rng.range(cfg.power[0],cfg.power[1])*gain;
      a.floor=(ground??-Infinity)+.0027;
      if (kind==='rain'||kind==='drop') {
        a.floor=(this.world.groundHeight(a.p.x,a.p.z,a.p.y+.113)??-Infinity)+.0027;
        a.lifetime=Math.min(2.37,Math.max(.07,(a.p.y-a.floor)/Math.max(1,-a.motion.y)+.052));
      }
    }
    this.peak=Math.max(this.peak,this.live);this.launched+=count;
  }
  private retire(index:number):void {
    const slot=this.pile[index];
    this.pile[index]=this.pile[--this.live];
    this.pile[this.live]=slot;
  }
  cancel(ticket:number):void {
    for (let i=this.live-1;i>=0;i--) if (this.pile[i].ticket===ticket) this.retire(i);
  }
  step(dt:number,time:number):void {
    for (let i=this.live-1;i>=0;i--) {
      const a=this.pile[i],cfg=a.profile;
      a.age+=dt;
      if (a.age>a.lifetime) {this.retire(i); continue;}
      if (a.style===Brush.Spill||a.style===Brush.Ripple) continue;
      a.previous.copy(a.p);
      a.motion.y+=((cfg.buoyancy||0)-cfg.gravity)*dt;
      if (cfg.drift) {
        a.motion.x+=Math.sin(a.seed*76.2+time*1.937)*cfg.drift*dt;
        a.motion.z+=Math.cos(a.seed*43.8+time*2.751)*cfg.drift*dt;
      }
      a.motion.multiplyScalar(1/(1+cfg.drag*dt));
      a.p.addScaledVector(a.motion,dt);
      a.angle+=a.turn*dt;
      if (!(a.p.y<a.floor && a.motion.y<0)) continue;
      const use=this.world.groundHeight(a.p.x,a.p.z,a.floor+.536);
      a.floor=(use??-Infinity)+.0027;
      if (a.p.y>a.floor) continue;
      a.p.y=a.floor;a.touches++;
      if (cfg.stick) {
        const water=a.kind==='rain'||a.kind==='drop';
        a.style=water?Brush.Ripple:Brush.Spill;
        a.previous.copy(a.p);
        a.age=0;a.motion.setScalar(0);
        a.lifetime=water?.337:2.44+a.seed;
        a.power*=water?.729:.836;
        a.size=water?.097+a.seed*.056:a.size*(2.16+a.seed*2.68);
        this.wet++;
      } else if (cfg.bounce>0 && a.touches<3 && a.motion.y<-.617) {
        a.motion.y*=-cfg.bounce;a.motion.x*=.743;a.motion.z*=.743;
        a.power*=.642;a.turn*=-.463;this.rebounds++;
      } else this.retire(i);
    }
  }
  render(light:Sheets,solid:Sheets,alpha:number):void {
    for (let i=0;i<this.live;i++) {
      const a=this.pile[i],s=a.style;
      const head=this.head.lerpVectors(a.previous,a.p,alpha);
      const t=Math.min(1,a.age/a.lifetime),remain=1-t;
      const color=this.shade.copy(a.color);
      const bank=s<Brush.Cloud?light:solid;
      const power=a.power*Math.min(1,remain*4.417);
      const radius=a.size;
      if (s===Brush.Needle) {
        const tail=this.tail.copy(head).addScaledVector(a.motion,-a.profile.stretch*(.68+.447*a.seed));
        const width=Math.max(radius,head.distanceTo(light.eye)*.000616);
        const electric=a.color.z>a.color.x;
        if (!electric) color.lerp(rust,t*.733);
        light.line(tail,head,width*.659,width,Brush.Needle,color,power*(.36+.64*remain),t,a.seed);
        if (a.seed>.811 && a.kind==='hot' && t<.571)
          light.card(head,width*4.4,width*4.4,a.angle,Brush.Glint,color,power*.56,t,a.seed);
      } else if (s===Brush.Cloud||s===Brush.Vent) {
        const width=radius*(1+t*(a.profile.grow??1.81));
        const env=Math.min(1,t*8.535)*Math.min(1,remain*1.634);
        solid.card(head,width,width*(1.011+a.seed*.423),a.angle,s,color,power*env,t,a.seed);
      } else if (s===Brush.Ripple || s===Brush.Spill) {
        const width=radius*(s===Brush.Spill?.2+.8*Math.min(1,t*9):.221+t*.832);
        solid.card(head,width,width*(s===Brush.Spill?.48+a.seed*.325:1),a.angle,
          s,color,power*(s===Brush.Spill?1:remain),t,a.seed,up);
      } else if (s===Brush.Oil || s===Brush.Drop) {
        const delta=this.axis.copy(a.motion);
        const length=Math.min(radius*4,radius+delta.length()*a.profile.stretch*.473);
        this.tangent.copy(solid.right);
        const orientation=Math.atan2(delta.dot(this.tangent),-delta.dot(solid.up));
        solid.card(head,radius,length,orientation,s,color,power,t,a.seed);
      } else if (s===Brush.Ceramic||s===Brush.Shard||s===Brush.Ash) {
        const width=radius*(.246+.754*Math.abs(Math.sin(a.seed*27.1+a.angle*1.673)));
        solid.card(head,width,radius*(1.077+a.seed),a.angle,s,color,power,t,a.seed);
      } else {
        const shimmer=s===Brush.Glint?.471+.529*Math.sin(23*t+a.seed*14)**2:1;
        bank.card(head,radius,radius,a.angle,s,color,power*shimmer,t,a.seed);
      }
    }
  }
  clear():void {this.live=this.peak=this.launched=this.dropped=this.wet=this.rebounds=0;}
}

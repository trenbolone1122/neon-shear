import {tint,type Beacon,type District} from '../world/blueprint';
import type {Vec3} from '../shared/contracts';

interface Emitter {
  x:number;y:number;z:number;
  reach2:number;strength:number;
  tint:Vec3;owner:number;
}
interface Probe {color:Vec3;intensity:number}

const stride=65536;
const cell=(coordinate:number)=>Math.floor(coordinate*.25);
const empty:readonly Emitter[]=[];

/**
 * Sparse, exact broad phase for the CPU probes. The GPU's brick volume
 * includes extra diffuse emitters and trilinear filtering; using it as
 * an approximation here would change the armour and petal colours.
 *
 * A beacon in the immutable district plan reaches a sphere of radius
 * 1.5 * range. Insert its conservative XZ footprint in plan order, once
 * at startup. Probe positions are *not* quantised. Keep all arithmetic
 * on doubles, even at the footprint boundary, and retain the same final
 * 3D distance test, falloff and summation order as the full scan.
 */
export class Irradiance {
  private readonly cells=new Map<number,Emitter[]>();
  constructor(private readonly plan:District) {
    for(const lamp of plan.lamps)this.register(lamp);
  }
  private register(spot:Beacon):void {
    const {x,y,z}=spot.position;
    const reach2=spot.range*spot.range*2.25;
    // Grow by a sliver so round-off in x-radius or z-radius cannot
    // remove a candidate at a shared edge. It never increases reach2.
    const extent=Math.sqrt(reach2)+1e-7;
    const x0=cell(x-extent),x1=cell(x+extent),z0=cell(z-extent),z1=cell(z+extent);
    const emitter:Emitter={x,y,z,reach2,strength:spot.strength,tint:tint(spot.tint),owner:spot.ownerId??0};
    for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){
      const key=i*stride+j;
      let list=this.cells.get(key);
      if(!list)this.cells.set(key,list=[]);
      list.push(emitter);
    }
  }
  sample(p:Vec3,probe:Probe):Probe {
    const nearby=this.cells.get(cell(p.x)*stride+cell(p.z))??empty;
    let r=.095,g=.18,b=.245;
    for(let i=0;i<nearby.length;i++){
      const spot=nearby[i];
      const d2=(spot.x-p.x)**2+(spot.y-p.y)**2+(spot.z-p.z)**2;
      const reach2=spot.reach2;
      if(d2>=reach2)continue;
      // Glass fractures, signal changes and checkpoint resets take
      // effect on this very call, not when a cached colour expires.
      if(spot.owner&&this.plan.unpowered(spot.owner))continue;
      const weight=(1-d2/reach2)**2*spot.strength/(d2+4)*.38;
      const t=spot.tint;
      r+=weight*t.x;g+=weight*t.y;b+=weight*t.z;
    }
    const scale=probe.intensity=Math.max(r,g,b),color=probe.color;
    color.x=r/scale;color.y=g/scale;color.z=b/scale;
    return probe;
  }
}

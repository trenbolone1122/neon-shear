/**
 * Immutable CPU backing for a relightable volume page.
 *
 * A simple "subtract the broken lamp" is not exact. The field adds
 * double-precision terms to float32 storage in source order and applies a
 * nonlinear transfer function. At a quantization boundary, a reordered sum
 * or rounded subtraction changes the voxel. A non-emitting moving leaf can
 * change several OTHER lights at once. Store the original order, including
 * the untouched full-precision multiplications after any conditional term.
 *
 * Most pages have no mutable sources at all. Of the remaining pages, those
 * with at most three independent owners are already cheap enough to bake all
 * combinations. Keep complete original RGBA8 values for every such state;
 * identical states share the very same byte array. For denser circuitry or
 * a full lookup budget keep a linear replay rather than growing a 2^N table.
 */

type Gate={
  // -1 means an unconditional source. A chain of parents is a conjunction
  // of blocker-off requirements, NOT a choice of the closest blocker.
  owner:number;
  parent:number;
  blocked:Map<number,number>|undefined;
};

export type LightingCity={unpowered(owner:number):boolean};
export type Encode=(buffer:Float32Array,output:Uint8Array)=>void;
export type PageBacking={
  readonly bytes:number;
  readonly paths:number;
  readonly compiled:boolean;
  render(city:LightingCity,scratch:Float32Array,output:Uint8Array,encode:Encode):Uint8Array;
};

function equal(a:Uint8Array,b:Uint8Array):boolean {
  if (a.length!==b.length) return false;
  for (let i=0;i<a.length;i++) if (a[i]!==b[i]) return false;
  return true;
}

class Lookup implements PageBacking {
  readonly compiled=true;
  readonly paths:number;
  constructor(private readonly owners:readonly number[],private readonly states:Uint8Array[],
    readonly bytes:number) {
    this.paths=states.length;
  }
  render(city:LightingCity):Uint8Array {
    let state=0;
    for (let i=0;i<this.owners.length;i++)
      if (city.unpowered(this.owners[i])) state|=1<<i;
    return this.states[state];
  }
}

/** No JS object allocation, visibility query or floating-point division
 * on replay. A prefix ends individually for each voxel at its first
 * potentially variable term. Static terms AFTER that must still replay. */
class Ordered implements PageBacking {
  readonly compiled=false;
  readonly bytes:number;
  readonly paths=0;
  private readonly gates:Int32Array;
  private readonly enabled:Uint8Array;
  private readonly off:Uint8Array;
  private readonly terms:Float64Array;
  constructor(readonly owners:readonly number[],private readonly base:Float32Array,
    gates:Gate[],terms:number[]) {
    this.gates=new Int32Array(gates.length*2);
    for (let i=0;i<gates.length;i++) {
      this.gates[i*2]=gates[i].owner;
      this.gates[i*2+1]=gates[i].parent;
    }
    this.enabled=new Uint8Array(gates.length);
    this.enabled[0]=1;
    this.off=new Uint8Array(owners.length);
    this.terms=new Float64Array(terms);
    this.bytes=this.gates.byteLength+this.enabled.byteLength+this.off.byteLength+
      this.terms.byteLength+this.base.byteLength;
  }
  private sum(scratch:Float32Array):void {
    const ok=this.enabled,off=this.off,g=this.gates;
    for (let i=1;i<ok.length;i++) {
      const owner=g[2*i],parent=g[2*i+1];
      ok[i]=parent<0?1-off[owner]:off[owner]&ok[parent];
    }
    scratch.set(this.base);
    const t=this.terms;
    for (let i=0;i<t.length;i+=5) {
      if (!ok[t[i]]) continue;
      const p=t[i+1];
      scratch[p]+=t[i+2];scratch[p+1]+=t[i+3];scratch[p+2]+=t[i+4];
    }
  }
  render(city:LightingCity,scratch:Float32Array,output:Uint8Array,encode:Encode):Uint8Array {
    for (let i=0;i<this.owners.length;i++) this.off[i]=+city.unpowered(this.owners[i]);
    this.sum(scratch);
    encode(scratch,output);
    return output;
  }
  bake(scratch:Float32Array,encode:Encode,maxBytes:number):PageBacking {
    if (this.owners.length>3) return this;
    const cases=1<<this.owners.length;
    const bytes=scratch.length/3*4;
    if (bytes*cases>maxBytes) return this;
    const states:Uint8Array[]=[];
    let total=0;
    for (let state=0;state<cases;state++) {
      for (let i=0;i<this.owners.length;i++) this.off[i]=(state>>i)&1;
      this.sum(scratch);
      const out=new Uint8Array(bytes);
      encode(scratch,out);
      let shared=false;
      for (let j=0;j<states.length;j++) {
        if (!equal(out,states[j])) continue;
        states.push(states[j]);
        shared=true;
        break;
      }
      if (!shared) {
        states.push(out);
        total+=out.byteLength;
      }
    }
    return new Lookup(this.owners,states,total);
  }
}

/** One reusable writer for the boot-time ray walk. Condition 0 is the
 * unconditional source, -1 means a permanently dark ray. Everything else is
 * a direct index into a small per-page decision graph in dependency order. */
export class RadianceWriter {
  private readonly prefix:Float32Array;
  private readonly split:Uint8Array;
  private readonly ownerMap=new Map<number,number>();
  private readonly primary=new Map<number,number>();
  private readonly conditions:Gate[]=[];
  private readonly terms:number[]=[];
  constructor(values:number) {
    this.prefix=new Float32Array(values);
    this.split=new Uint8Array(values/3);
  }
  begin(owners:readonly number[]):void {
    this.prefix.fill(0);
    this.split.fill(0);
    this.ownerMap.clear();
    this.primary.clear();
    this.conditions.length=0;
    this.terms.length=0;
    this.conditions.push({owner:-1,parent:-1,blocked:undefined});
    for(let i=0;i<owners.length;i++) {
      this.ownerMap.set(owners[i],i);
      this.primary.set(owners[i],this.conditions.length);
      this.conditions.push({owner:i,parent:-1,blocked:undefined});
    }
  }
  source(id:number,city:LightingCity):number {
    return id===0?0:this.primary.get(id)??(city.unpowered(id)?-1:0);
  }
  through(test:number,id:number):number {
    const gate=this.conditions[test];
    const cached=gate.blocked?.get(id);
    if (cached!==undefined) return cached;
    const owner=this.ownerMap.get(id);
    if (owner===undefined) throw Error('Unregistered volume occluder '+id);
    const index=this.conditions.length;
    this.conditions.push({owner,parent:test,blocked:undefined});
    (gate.blocked??=new Map()).set(id,index);
    return index;
  }
  contribute(test:number,p:number,r:number,g:number,b:number):void {
    if (!test&&!this.split[p/3]) {
      const s=this.prefix;
      s[p]+=r;s[p+1]+=g;s[p+2]+=b;
      return;
    }
    this.split[p/3]=1;
    this.terms.push(test,p,r,g,b);
  }
  finish(scratch:Float32Array,encode:Encode,maxBytes:number):PageBacking {
    const replay=new Ordered([...this.ownerMap.keys()],this.prefix.slice(),this.conditions,this.terms);
    return replay.bake(scratch,encode,maxBytes);
  }
}

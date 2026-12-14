import {describe,expect,it} from 'vitest';
import {Rng} from 'kiln-engine/core';
import {NoColorSpace,LinearMipmapLinearFilter,Matrix4,Vector3} from 'three/webgpu';
import {blossom,umbel,petalRim,type Emitter,type Tissue,type Blossom} from '../../src/world/yoshino';
import {bakeFlorets} from '../../src/lighting/florets';
import {Press,Skin,type Point} from '../../src/world/fabricator';
import {cherry,cherryBough} from '../../src/world/blossoms';
import {gardens,limbs,type Knot} from '../../src/world/gardens';
import {planRoute} from '../../src/world/route';
import {at,type Placement,type Solid} from '../../src/world/blueprint';
import {cherryExcursion,cherryRoundoff,groupMasters,masterLevels,masterStates,
  plantedBounds,pressMaster} from '../../src/world/repertoire';
import {Sakura} from '../../src/vfx/petals';
import {Cue} from '../../src/vfx/cues';
import type {AmbientEmitterSpot,WorldApi} from '../../src/shared/contracts';

const seed=489935321;
const z:Point=[0,0,1];
const dist=(p:Point,q:Point)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
const offset=(a:Point,b:Point)=>new Vector3(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

/** Independent checks on the actual curves and revolutions that feed
 * both output paths. A visually plausible cutout is not evidence of
 * five two-sided petals, healthy normals or a live separate stamen. */
function morphology(stage:Blossom['stage']) {
  const counts=new Map<Tissue,number>();
  const swatches=new Set<number>();
  const invalid=new Set<string>();
  const emit:Emitter=(part,v,idx,both)=>{
    counts.set(part,1+(counts.get(part)??0));
    if((part==='corolla')!==both)invalid.add(part+' sidedness');
    if(!idx.length||idx.length%3)invalid.add(part+' faces');
    for(const item of v) {
      const {p,n,paint,value,u,v,ao}=item;
      if(![...p,...n,paint,value,u,v,ao].every(Number.isFinite))invalid.add(part+' finite');
      if(Math.abs(Math.hypot(...n)-1)>1e-6)invalid.add(part+' unit');
      if(ao<0||ao>1.25)invalid.add(part+' optical depth');
      if(part==='corolla'&&v>.85)swatches.add(paint);
    }
    for(let i=0;i<idx.length;i+=3) {
      const a=v[idx[i]].p,b=v[idx[i+1]].p,c=v[idx[i+2]].p;
      const surface=offset(b,a).cross(offset(c,a));
      if(surface.lengthSq()<1e-28)invalid.add(part+' degenerate');
    }
  };
  blossom(emit,{root:[.004,-.017,-.028],disc:[0,0,0],axis:z,radius:.017,roll:.716,stage},new Rng(91));
  expect([...invalid]).toEqual([]);
  return {counts,swatches};
}

describe('Somei Yoshino: flowering, not leaf geometry',()=>{
  it('has a broad distal half, a narrow claw and a central apical sinus between two lobes',()=>{
    const notch=petalRim.find(([x,y])=>Math.abs(x)<.01&&y>.79);
    expect(notch).toBeDefined();
    const high=(side:number)=>Math.max(...petalRim.filter(([x])=>x*side>.05).map(([,y])=>y));
    for(const side of [-1,1])expect(high(side)-notch![1]).toBeGreaterThan(.063);
    const widest=(lo:number,hi:number)=>Math.max(...petalRim.filter(([,y])=>y>=lo&&y<hi)
      .map(([x])=>Math.abs(x)));
    expect(widest(.52,.82)).toBeGreaterThan(widest(.04,.18)*1.65);
    // A four-point diamond, triangle or short faceted fan cannot pass.
    expect(petalRim.length).toBeGreaterThanOrEqual(36);
  });
  it('opens five separate cupped surfaces above the hypanthium and a tuft of fine stamens',()=>{
    const {counts,swatches}=morphology('open');
    expect(counts.get('corolla')).toBe(5);
    expect(counts.get('calyx')).toBeGreaterThanOrEqual(1);
    expect(counts.get('pollen')).toBeGreaterThanOrEqual(18);
    expect(counts.get('filament')).toBeGreaterThanOrEqual(counts.get('pollen')!);
    expect(swatches.size).toBeGreaterThan(1);
    for(const srgb of swatches) {
      const r=srgb>>16,g=srgb>>8&255,b=srgb&255;
      expect(r).toBeGreaterThan(236);
      expect(Math.min(g,b)).toBeGreaterThan(197);
      expect(r-g).toBeGreaterThan(32);
      expect(r-g).toBeLessThan(51);
      expect(b-g).toBeGreaterThan(4);
    }
    expect(morphology('cup').counts.get('corolla')).toBe(5);
    const shut=morphology('bud').counts;
    expect(shut.get('bud')).toBe(1);
    expect(shut.get('calyx')).toBe(2);
    expect(shut.has('corolla')).toBe(false);
    expect(shut.has('pollen')).toBe(false);
  });
  it('separates three to six pedicels from a shared spur at centimetre scale',()=>{
    const root:Point=[.431,1.917,2.221];
    const closed=()=>{};
    for(const n of [3,4,5,6]) {
      const group=umbel(closed,root,z,n,new Rng(17*n));
      expect(group.length).toBe(n);
      for(const flower of group) {
        expect(flower.root).toBe(root);
        expect(dist(flower.disc,root)).toBeGreaterThan(.014);
        expect(dist(flower.disc,root)).toBeLessThan(.042);
        expect(flower.radius*2).toBeGreaterThan(.03);
        expect(flower.radius*2).toBeLessThan(.04);
      }
    }
    for(const n of [2,7])expect(()=>umbel(closed,root,z,n,new Rng(123))).toThrow('3–6');
  });
});

describe('Yoshino cluster relief and streaming masters',()=>{
  it('resolves three sleeves and four smaller pendant windows with a clear gutter and relief',()=>{
    const a=bakeFlorets(seed),b=bakeFlorets(seed);
    try {
      expect(a.colorSpace).toBe(NoColorSpace);
      expect(a.image.width).toBe(1024);
      expect(a.image.height).toBe(1024);
      expect(a.generateMipmaps).toBe(true);
      expect(a.minFilter).toBe(LinearMipmapLinearFilter);
      const data=a.image.data as Uint8Array,repeat=b.image.data as Uint8Array;
      expect(data.every((value,i)=>value===repeat[i])).toBe(true);
      const windows=[[0,512,512],[512,512,512],[0,0,512],
        [512,0,256],[768,0,256],[512,256,256],[768,256,256]];
      const footprints=new Set<number>();
      for(const [x0,y0,n] of windows) {
        let inside=0,edge=0,invalid=0,lip=0,low=255,high=0;
        for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
          const i=4*(x+x0+1024*(y+y0));
          const alpha=data[i+3];
          if(Math.max(data[i],data[i+1],data[i+2])>alpha)invalid++;
          if(!alpha)continue;
          if(Math.min(x,y,n-1-x,n-1-y)<6)lip++;
          if(alpha<255)edge++;
          if(alpha>255*.309)inside++;
          if(alpha===255) {low=Math.min(low,data[i]);high=Math.max(high,data[i]);}
        }
        expect(invalid).toBe(0);
        expect(lip).toBe(0);
        // The new sleeves have a substantial open margin and real
        // gaps between umbels. A contiguous carpet must not pass.
        expect(inside/(n*n)).toBeGreaterThan(n===512?.187:.124);
        expect(inside/(n*n)).toBeLessThan(.37);
        expect(edge).toBeGreaterThan(n===512?3300:720);
        expect(high-low).toBeGreaterThan(105);
        footprints.add(inside);
      }
      expect(footprints.size).toBe(7);
    } finally {a.dispose();b.dispose();}
  },20000);

  it('keeps each scaffold connected, with a low fork and an independently cuttable six-span bough',()=>{
    const forms=new Set<string>();
    for(const k of [0,1,2]) {
      const {root,arms,low}=limbs(k);
      const structural=new Set(root);
      const first=arms.filter(path=>root.includes(path[0])&&path[0][1]<2.71);
      expect(first.length).toBeGreaterThanOrEqual(3);
      expect(root[0][3]).toBeGreaterThan(.34);
      expect(root[0][3]).toBeLessThan(.61);
      expect(low.length-1).toBe(6);
      expect(root.includes(low[0])).toBe(true);
      for(const path of arms) {
        expect(structural.has(path[0])).toBe(true);
        expect(path.at(-1)![3]).toBeLessThan(.022);
        for(const knot of path)structural.add(knot);
      }
      forms.add(JSON.stringify(root.at(-1)));
    }
    expect(forms.size).toBe(3);
  });

  it('covers all 20 plantings with permanent arm capsules and six separately owned cuttable spans',()=>{
    const world=planRoute(seed);
    gardens(world);
    const trees=world.props.filter(p=>p.type==='cherry');
    const boughs=world.props.filter(p=>p.type==='cherryBough');
    const drops=world.ambientSpots.filter(p=>p.kind==='petals');
    const count=new Map<number,number>();
    expect(trees).toHaveLength(20);
    expect(boughs).toHaveLength(trees.length);
    expect(drops).toHaveLength(trees.length);
    const unclaimed=new Set(boughs.map(b=>b.ownerId));
    const owned=(p:Placement)=>world.sections[p.section].solids.filter(q=>q.surface.ownerId===p.ownerId);
    const where=(p:Placement,q:Knot)=>{
      const v=at(p,q[0],q[1],-q[2]);
      return new Vector3(v.x,v.y,v.z);
    };
    // Verify both ends of the transformed centreline, not only a
    // global count. This also catches a mirrored or unrotated fork,
    // a vertical placeholder, and lost collision after a tier change.
    const span=(s:Solid,p:Placement,a:Knot,b:Knot)=>{
      const limb=s.limb!;
      expect(s.shape).toBe('limb');
      expect(s.obstacle).toBe(true);
      expect(s.surface.kind).toBe(p.type==='cherry'?'wall':'breakable');
      const m=new Vector3(s.origin.x,s.origin.y,s.origin.z);
      const half=new Vector3(limb.x,limb.y,limb.z);
      const A=where(p,a),B=where(p,b);
      const lo=m.clone().sub(half),hi=m.clone().add(half);
      expect(lo.distanceTo(A.y<B.y?A:B)).toBeLessThan(1e-8);
      expect(hi.distanceTo(A.y<B.y?B:A)).toBeLessThan(1e-8);
      expect(limb.r).toBeGreaterThanOrEqual(.5*(a[3]+b[3]));
    };
    for(const p of trees) {
      count.set(p.section,(count.get(p.section)??0)+1);
      const detached=boughs.find(b=>b.section===p.section&&b.variation===p.variation&&
        b.origin.x===p.origin.x&&b.origin.z===p.origin.z)!;
      expect(detached).toBeDefined();
      expect(unclaimed.delete(detached.ownerId)).toBe(true);
      expect(world.breakableProps.get(detached.ownerId)).toBe(detached);
      expect(world.breakableProps.has(p.ownerId)).toBe(false);
      const fixed=owned(p),moving=owned(detached);
      expect(fixed[0].shape).toBe('drum');
      expect(fixed[0].obstacle).toBe(true);
      const {root,arms,low}=limbs(p.variation);
      let next=1;
      for(const path of [root,...arms])for(let i=1;i<path.length;i++) {
        if(path[i-1][3]<.032)break;
        span(fixed[next++],p,path[i-1],path[i]);
      }
      // The permanent stump stays after just the low spray detaches.
      expect(fixed).toHaveLength(next+1);
      expect(fixed[next].shape).toBe('limb');
      expect(fixed[next].surface.kind).toBe('wall');
      expect(moving).toHaveLength(6);
      for(let i=1;i<low.length;i++)span(moving[i-1],detached,low[i-1],low[i]);
    }
    expect(unclaimed.size).toBe(0);
    expect([...count]).toEqual([[2,1],[22,1],[30,1],[36,3],[76,1],[79,2],[81,8],[83,1],[85,2]]);
  });

  it('encloses every planted vertex at both wind extremes, including fragments and all three tiers',()=>{
    const world=planRoute(seed);
    gardens(world);
    const groups=groupMasters(world);
    const point=new Vector3(),lo=new Vector3(),hi=new Vector3();
    let installed=0,vertices=0,outside=0;
    let looseXZ=0,tightXZ=0;
    expect(cherryExcursion).toBeGreaterThanOrEqual(.012);
    expect(cherryRoundoff).toBeGreaterThanOrEqual(.012);
    for(const group of groups.values()) {
      const master=group[0];
      if(master.type!=='cherry'&&master.type!=='cherryBough') continue;
      for(let state=0;state<masterStates(world,master);state++) {
        for(let lod=0;lod<masterLevels(master,state);lod++) {
          const component=pressMaster(master,state,lod),g=component.geometry;
          try {
            expect(component.panes).toHaveLength(0);
            const pos=g.getAttribute('position');
            for(const p of group) {
              const {x,y,z}=p.origin;
              const pose=new Matrix4().makeRotationY(p.yaw).setPosition(x,y,z);
              const box=plantedBounds(g,pose);
              const coarse=g.boundingBox!.clone().applyMatrix4(pose);
              looseXZ+=(coarse.max.x-coarse.min.x)*(coarse.max.z-coarse.min.z);
              tightXZ+=(box.max.x-box.min.x)*(box.max.z-box.min.z);
              // f32 instance matrix, a second independent transform via
              // Three, plus signed worst-case motion on all three axes.
              // In an AABB these opposite corners prove all eight.
              const packed=pose.clone().fromArray(new Float32Array(pose.elements));
              for(let j=0;j<pos.count;j++) {
                point.fromBufferAttribute(pos,j).applyMatrix4(packed);
                point.set(Math.fround(point.x),Math.fround(point.y),Math.fround(point.z));
                lo.copy(point).addScalar(-cherryExcursion);
                hi.copy(point).addScalar(cherryExcursion);
                if(!box.containsPoint(lo)||!box.containsPoint(hi))outside++;
              }
              vertices+=pos.count;
              installed++;
            }
          } finally {g.dispose();}
        }
      }
    }
    expect(installed).toBe(20*(3+3+1));
    expect(vertices).toBeGreaterThan(3000000);
    expect(outside).toBe(0);
    expect(tightXZ).toBeLessThan(looseXZ);
  },30000);

  it('fits the RC2 per-tree submission ceilings in all variants while retaining the same spur centres',()=>{
    const limits=[[137753,138325,137989],[23566,23566,23566],[10971,10971,10971]];
    for(const k of [0,1,2]) {
      const signature=new Set<string>();
      for(const lod of [0,1,2]) {
        let sum=0,groups=0;
        for(const make of [cherry,cherryBough]) {
          const builder=new Press(lod);
          make(builder,k);
          const g=builder.finish();
          try {
            const pos=g.getAttribute('position'),skin=g.getAttribute('alloy');
            const index=g.getIndex()!;
            sum+=index.count/3;
            if(make===cherry) {
              const box=g.boundingBox!.getSize(new Vector3());
              expect(box.x).toBeGreaterThan(box.y);
              expect(box.y).toBeGreaterThan(5);
            }
            if(make!==cherry)continue;
            let mismatch=0,light=0,dark=1,clearBark=0,badBark=0,badNormal=0;
            const palette=g.getAttribute('pigment'),normal=g.getAttribute('normal');
            const pages=new Set<number>();
            for(let j=0;j<pos.count;j++) {
              const n=new Vector3().fromBufferAttribute(normal,j);
              if(!Number.isFinite(n.length())||Math.abs(1-n.length())>.0001)badNormal++;
              if(skin.getX(j)===Skin.Bark&&pos.getY(j)>.82&&pos.getY(j)<1.43) {
                const r=palette.getX(j),b=palette.getZ(j),g=palette.getY(j);
                if(Math.max(r,g,b)>.159||r>g+.026||r>b+.059)badBark++;
                clearBark++;
              }
              if(skin.getX(j)!==Skin.Floret)continue;
              pages.add(skin.getZ(j));
              dark=Math.min(dark,skin.getW(j));light=Math.max(light,skin.getW(j));
              const centre=new Vector3();
              // 4 front vertices followed by 4 identical reverse vertices.
              for(let h=0;h<4;h++) {
                const q=new Vector3().fromBufferAttribute(pos,j+h);
                const back=new Vector3().fromBufferAttribute(pos,j+h+4);
                if(!q.equals(back))mismatch++;
                centre.add(q);
              }
              const key=centre.multiplyScalar(.25).toArray().map(c=>Math.round(c*1000)).join(',');
              if(lod===0)signature.add(key);
              else if(!signature.has(key))mismatch++;
              groups++;
              j+=7;
            }
            // Rounding a resized four-corner centre can move a couple of
            // values across a half-millimetre quantisation boundary.
            expect(badNormal).toBe(0);
            expect(clearBark).toBeGreaterThan(9);
            expect(badBark).toBe(0);
            expect(pages.size).toBe(4);
            expect(light-dark).toBeGreaterThan(.55);
            expect(mismatch).toBeLessThan(6);
          } finally {g.dispose();}
        }
        expect(groups).toBeGreaterThan(1400);
        expect(sum).toBeLessThanOrEqual(limits[lod][k]);
      }
    }
  },30000);
});

describe('Surface-assisted petal fall',()=>{
  it('catches centimetre-scale petals on real bench slats and wets the lower paving, not the seat',()=>{
    const v=(x:number,y:number,z:number)=>new Vector3(x,y,z);
    const spot:AmbientEmitterSpot={id:83,kind:'petals',position:v(0,4.76,0),
      normal:v(0,1,0),scale:3.3,tint:v(.939,.812,.854)};
    const yaw=1.207;
    const chair={type:'bench',origin:v(2.72,0,.17),s:Math.sin(yaw),c:Math.cos(yaw)};
    const ring={type:'cherry',origin:v(0,0,0)};
    const world={ambientSpots:[spot],plan:{props:[chair,ring]},
      groundHeight:()=>0,groundWetness:()=>.91} as unknown as WorldApi;
    const dice=new Rng('rain on the garden seat'),pool=new Sakura(world,dice,()=>0);
    const cue=new Cue();
    cue.assign('petalFall',spot,123,dice);
    pool.admit(cue);
    const initial=pool.born;
    const samples=pool.bank.slice(0,pool.live);
    expect(samples.every(p=>p.length*2>=.014&&p.length*2<.025)).toBe(true);
    const caught=samples.filter(p=>p.seat&&p.settled);
    expect(caught.length).toBeGreaterThan(9);
    for(const p of caught) {
      expect(p.p.y).toBeGreaterThan(.507);
      expect(p.p.y).toBeLessThan(.513);
      expect(p.wet).toBeLessThan(.4);
      const transverse=(p.p.x-chair.origin.x)*chair.s+(p.p.z-chair.origin.z)*chair.c;
      const n=Math.round(transverse/.145+1.5);
      expect(Math.abs(transverse-(n-1.5)*.145)).toBeLessThan(.057);
    }
    for(let i=0;i<360;i++) {
      pool.advance(cue,1/120);
      pool.step(1/120,(i+1)/120,spot.position);
    }
    expect(pool.born-initial).toBeGreaterThan(9);
    expect(pool.born-initial).toBeLessThan(17);
    expect(pool.floating).toBeGreaterThan(36);
    expect(pool.impacts).toBeGreaterThan(0);
    expect(pool.reclaimed).toBe(0);
  });
});

import {describe,it,expect} from 'vitest';
import * as T from 'three/webgpu';
import {PracticalSurvey,SourcePose,registerLamp,sourcePose} from '../../src/lighting/emitters';
import {serviceLights,printWorklights} from '../../src/world/worklights';
import {Press} from '../../src/world/fabricator';
import {District,at,frame,V,type Placement} from '../../src/world/blueprint';
import {planRoute} from '../../src/world/route';
import {linedSluice} from '../../src/world/outfall';
import {RibbonField} from '../../src/lighting/ribbons';

const yoke=(p:ReturnType<typeof serviceLights>[number],e:NonNullable<PracticalSurvey['spots'][number]['emitter']>)=>{
  const d=new T.Vector3().subVectors(p.target,p.position).normalize();
  const arm=new T.Vector3(e.u,e.v,e.w);
  const offset=new T.Vector3(e.x,e.y,e.z).sub(p.position);
  // Centre of the real lens is behind the nearby shadow camera, not
  // behind a different circuit or the diffuse fill's position.
  expect(offset.length()).toBeCloseTo(.022,6);
  expect(offset.normalize().dot(d)).toBeCloseTo(-1,6);
  expect(arm.dot(d)).toBeCloseTo(0,6);
  expect(arm.length()*2).toBeCloseTo(p.aperture,6);
  expect(e.radius).toBeCloseTo(.1145,6);
};
describe('Optics • measured emitters, not pooled point images',()=>{
  it('measures the centreline through the four real corners of a slanted, turned dash',()=>{
    const b=new Press();
    const basis=frame(V(3,1,4),Math.PI*.5);
    b.resetFrame(basis);
    b.light(0xff551a,1.21);
    b.ribbon([0,0,0],[.06,0,0],[.06,1,-2],[0,1,-2]);
    b.coat(0x7f7f7f).ribbon([0,0,0],[.06,0,0],[.06,2,-2],[0,2,-2]);
    expect(b.phosphors).toHaveLength(1);
    const t=b.phosphors[0];
    expect(t.lead).toBe(true);
    const centre=at(basis,.03,.5,1);
    for(const k of ['x','y','z'] as const) expect(t[k]).toBeCloseTo(centre[k],8);
    expect(t.radius).toBeCloseTo(.03,8);
    expect(t.u).toBeCloseTo(-1,8);expect(t.v).toBeCloseTo(.5,8);expect(t.w).toBeCloseTo(0,8);
  });
  it('meters both colours of the channel including longitudinal amber and transverse service slits',()=>{
    const city=planRoute(489935321),site=city.sections[46],b=new Press();
    for(const panel of site.solids) if(panel.feature==='bank'||panel.feature==='trough') linedSluice(b,site,panel);
    const strips=b.phosphors.filter(p=>p.lead);
    expect(strips.length).toBeGreaterThan(100);
    expect(strips.filter(p=>Math.abs(p.v)>.5&&p.colour.x>.95).length).toBeGreaterThan(9);
    expect(strips.filter(p=>Math.abs(p.w)>.28&&p.colour.z>.88).length).toBeGreaterThan(18);
    for(const p of strips) expect(p.radius).toBeLessThan(.065);
  });
  it('retires a source at its old centre, forgets it on a cut and never borrows a disabled circuit',()=>{
    const city=planRoute(489935321),b=new Press();
    const lamp=city.solids[0];
    const circuit={on:true};
    city.signals.set(lamp.id,circuit);
    b.light(0xff5819,2.7).box(.3,.5,-8.5,.044,.061,1.6);
    const field=new RibbonField(city),t=b.phosphors[0];
    field.measure(t,t.x,t.y,t.z,t.u,t.v,t.w,0,lamp.id,'gateSignal');
    const eye=new T.PerspectiveCamera(71,1.78,.03,280);
    eye.position.set(0,1.62,0);eye.lookAt(0,1.62,-9);field.update(eye,1);
    expect(field.stats.active).toBe(1);
    for(let j=0;j<61;j++) {
      eye.position.x=.65*Math.sin(j*.871);field.update(eye,1/60);
      expect(field.stats.active).toBe(1);
    }
    circuit.on=false;field.update(eye,1/60);
    expect(field.stats.active).toBe(0);
    circuit.on=true;field.update(eye,1/60);
    expect(field.stats.active).toBe(1);
    eye.position.z=-113;field.update(eye,1/60);expect(field.stats.active).toBe(0);
    eye.position.z=0;field.update(eye,1/60);expect(field.stats.active).toBe(1);
  });
  it('couples each service beam to the actual tilted lamp on different rolled routes',()=>{
    for(const seed of [489935321,7]) {
      const plan=planRoute(seed),lamps=serviceLights(plan);
      const sheet=new PracticalSurvey(plan,lamps);
      for(const q of plan.sections) {
        const press=new Press();
        printWorklights(press,q);
        sheet.capture(press.phosphors,q.id);
      }
      // A missing bar in one district must not be masked by an extra
      // in another. This is the independent placement manifest, not a
      // count computed from whatever emitters the renderer discovered.
      // Budget (lighting/rig.ts): every candidate competes for TWO
      // shadow spots total. Main and mirror share those slots, the
      // shadow maps and 16 separately pooled point lights. A mounting
      // here is NOT an extra per-pixel light, or a point reflection.
      const expected:Record<number,number>={
        0:3,2:3,3:3, // D00
        // D01 uses shop practicals only
        13:3,15:2, // D02
        19:1,25:2,26:2,27:2,28:3,29:1, // D03
        30:2,31:1,32:2,33:1,34:1,35:1,36:5, // D04
        37:1,38:1,39:1,40:2,41:1,42:2,43:1,44:4, // D05
        46:3,48:1,50:2,52:2, // D06
        56:1,57:2,58:1,59:1,60:2,61:5,62:2,63:1,64:1,65:1,66:1,67:1,68:1,69:2, // D07
        70:1,71:1,72:1,73:1,74:1,75:1,76:4,77:1, // D08
        // D09 uses garden practicals only
        86:3,87:2,88:4,89:2,91:2,92:2,93:1,94:1,95:1,96:2,97:2, // D10
        98:1,99:1,100:1,101:2,102:3,103:5, // D11
      };
      const actual:Record<number,number>={};
      for(const light of lamps)actual[light.section]=(actual[light.section]??0)+1;
      expect(actual).toEqual(expected);
      expect(lamps).toHaveLength(Object.values(expected).reduce((a,b)=>a+b,0));
      expect(sheet.finish().state().spots).toBe(lamps.length);
      for(const [i,p] of lamps.entries()) yoke(p,sheet.spots[i].emitter!);
    }
  });
  it('finds a narrow centreline when both ends lie outside the projector bin',()=>{
    const city=planRoute(17);
    for(const side of [-1,1]) {
      const position=V(side*7.115,5,side*7.088);
      const rgb=0x6affff,origin=frame(position,Math.PI*.25);
      const centre=at(origin,0,0,.022);
      const p={section:14,position,target:at(origin,0,0,-3),aperture:1.972,rgb,power:1041,angle:.4,range:21,mist:.117};
      const b=new Press();
      b.resetFrame(frame(centre,origin.yaw));
      b.light(rgb,1.63).box(0,0,0,p.aperture,.229,.039);
      const s=new PracticalSurvey(city,[p]);
      s.capture(b.phosphors,p.section);
      expect(s.finish().state().spots).toBe(1);
      yoke(p,s.spots[0].emitter!);
    }
  });
  it('gives a guide no specular source even if a matching light crosses its centre',()=>{
    const plan=planRoute(489935321);
    const sheet=new PracticalSurvey(plan,[]);
    const n=plan.lamps.filter(p=>p.diffuseOnly).length;
    expect(n).toBeGreaterThanOrEqual(5*8);
    for(const t of plan.lamps) if(t.diffuseOnly) {
      const b=new Press();
      b.resetFrame(frame(t.position,.172));
      b.light(t.tint,3.4).box(0,0,0,.147,.059,2.73,.009);
      sheet.capture(b.phosphors,t.section);
    }
    sheet.finish();
    const pose=new SourcePose();
    for(const [i,l] of plan.lamps.entries()) if(l.diffuseOnly) {
      const measured=sheet.points[i].emitter;
      expect(measured).toBeNull();
      pose.write(measured,plan);
      expect(pose.centre.w).toBe(0);
    }
  });
  it('rotates a long rail, isolates circuit ownership and zeros a relinquished slot',()=>{
    const plan=new District(43);
    const q=planRoute(43).sections[0];
    const origin=frame(V(3,.21,4),Math.PI*.5);
    const hull=plan.add(q,'prop',origin.origin,V(.3,.4,2.8),'breakable','neon',0x42e6ff);
    const a:Placement={...origin,section:q.id,type:'tubeRail',ownerId:hull.id,variation:0,tint:hull.paint};
    const power={on:true};
    plan.signals.set(hull.id,power);
    plan.lamps.push({section:0,position:at(origin,.031,.121,.067),tint:hull.paint,strength:18,range:8,ownerId:hull.id});
    plan.lamps.push({...plan.lamps[0],ownerId:undefined});
    const b=new Press();
    b.light(hull.paint,1.79).box(.031,.121,0,.11,.083,2.781,.008);
    const survey=new PracticalSurvey(plan,[]);
    survey.capture(b.phosphors,0,[a]);
    const table=survey.finish();
    expect(table.state().strips).toBe(1);
    expect(table.points[1].emitter).toBeNull();
    const l=new T.PointLight(),pose=registerLamp(l);
    expect(sourcePose(l)).toBe(pose);
    pose.write(table.points[0].emitter,plan);
    expect(pose.centre.w).toBeGreaterThan(0);
    expect(Math.abs(pose.arm.x)).toBeCloseTo(2.781/2,6);
    expect(Math.abs(pose.arm.z)).toBeCloseTo(0,6);
    power.on=false;pose.write(table.points[0].emitter,plan);
    expect(pose.centre.toArray()).toEqual([0,0,0,0]);
    power.on=true;hull.broken=true;pose.write(table.points[0].emitter,plan);
    expect(pose.centre.toArray()).toEqual([0,0,0,0]);
    hull.broken=false;pose.write(table.points[0].emitter,plan);
    expect(pose.centre.w).toBeGreaterThan(0);
    pose.write(null,plan);
    expect(pose.centre.toArray()).toEqual([0,0,0,0]);
    expect(pose.arm.toArray()).toEqual([0,0,0,1]);
    l.dispose();
  });
});

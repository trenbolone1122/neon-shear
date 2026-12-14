import * as T from 'three/webgpu';
import { button, createGame, defineModule } from 'kiln-engine';
import { createWorldModule } from '../world';
import { createPostModule } from '../post';
import { createVfxModule,type Effects } from '../vfx';
import { Fracture } from '../combat/fracture';
import { Impact } from '../combat/impact';
import { services,type CutEvent } from '../shared/contracts';
import { Foundry, roleNames,type Context,type Triple,type Role } from './data';
import { Battalion, Poses,cutSurface,hasStorage } from './armour';
import { Joints } from './joints';
import { Articulation } from './motion';
import { Fields } from './field';
import { Lineup } from './lineup';
import { Appearance } from './range';
import { prepareDistance } from './distant';
import { bindStudio, type StudioView } from './studio';

const subjects=['portrait','face','hand','dorsal','fight','bust','eye','ankle','waist',
  'burst','cutaway','crown','section','ground','stance','challenge','relay','voltage','back','gather','strike'] as const;
type Subject=typeof subjects[number];
const actions={next:button('ArrowRight'),previous:button('ArrowLeft'),level:button('KeyL'),
  fracture:button('Space'),rearm:button('KeyR')};
const inspector=defineModule<Context>({
  name:'inspection',requires:['world','vfx'],
  async init(ctx) {
    const view=ctx.render as StudioView;
    const world=services.world!;
    const effects=services.vfx as Effects;
    const impact=new Impact(ctx);
    const location=new T.Vector3(1.1,0,-27.14);
    const up=new T.Vector3(0,1,0);
    const paint=new Foundry();
    ctx.scope.add(()=>paint.dispose(),'inspection materials');
    const wanted=String(ctx.flags.role??'blade');
    const roles:readonly Role[]=wanted==='roster'?roleNames:wanted==='heavy'?['shield','brute']:
       wanted==='lineup'?['blade','shield','brute']:
       wanted==='swift'?['gunner','sniper','leaper']:[wanted as Role];
    await paint.load(ctx,view,roles);
    const multi=wanted==='lineup'||wanted==='roster';
    if (multi) await prepareDistance(ctx,paint);
    const poses=new Poses(multi?roles.length:1,0,hasStorage(view.host.renderer));
    const body=new Joints();
    const rig=new Articulation(body);
    const armies=roles.map(role=>new Battalion(paint.get(role),poses,paint.surfaces,view.scene));
    const line=multi?new Lineup(view,world,armies,poses):null;
    const appearance=new Appearance();
    let exposures=0;
    ctx.scope.add(()=>line?.dispose(),'inspection measure');
    const fields=new Fields(view.scene,1);
    let army=armies[0],kit=army.kit,clock=0;
    ctx.scope.add(()=>{for (const a of armies) a.dispose();fields.dispose();poses.dispose();},'inspection skin');
    const section=cutSurface(poses);
    const wreck=new Fracture(0,world,poses,view.scene,section);
    ctx.scope.add(()=>{wreck.dispose();section.dispose();},'inspection release');
    const focus=new T.Vector3(),lampAt=new T.Vector3();
    const offset=new T.Vector3(),look=new T.Vector3(),center=new T.Vector3();
    const label=document.getElementById('legend')!;
    label.hidden=!!ctx.flags.nohud;
    let detail=0,subject:Subject='portrait',heading=3.3;
    const contact=new T.Vector3(),plane=new T.Vector3(),edge=new T.Vector3(),from=new T.Vector3();
    let ambient=0,lastPart='',swingId=0;
    function update(alpha=1) {
      if (line?.active) {
        wreck.caps.visible=false;
        for (const a of armies) a.begin();
        fields.begin(clock);
        line.present(fields,detail,appearance.weight);
        for (const a of armies) a.commit();
        fields.commit();poses.upload();
        return;
      }
      body.build();
      body.point('waist',lampAt,0,.3,.044);
      const b=world.sampleAmbient(lampAt);
      ambient=b.intensity;
      const strength=Math.min(.38,b.intensity*.214);
      body.pose(0,poses,0,b.color,strength,wreck.broken);
      wreck.present(body.count,alpha,b.color,strength);
      poses.upload();
      for (const a of armies) a.begin();
      fields.begin(clock);
      if (!wreck.killed || wreck.active) {
        army.instance(0,detail);
        if (wreck.both) army.instance(0,detail,true);
        if (!wreck.broken && kit.spec.role==='shield') fields.add(body);
      }
      for (const a of armies) a.commit();
      fields.commit();
    }
    function rearm() {
      wreck.reset();
      effects.reset();
      lastPart='';plane.setScalar(0);contact.setScalar(0);
      update();
      return true;
    }
    function cut(part='waist',where:Triple=[0,.236,.109],perpendicular:Triple=[.384,.881,.223],
        velocity=43,seed=431,respond=true) {
      if (line?.active || !(part in kit.index) || wreck.killed) return false;
      plane.fromArray(perpendicular);
      if (plane.lengthSq()<1e-8) return false;
      plane.normalize().applyAxisAngle(up,heading);
      body.point(part,contact,...where);
      from.subVectors(contact,view.camera.position).normalize();
      edge.crossVectors(from,plane);
      if (edge.lengthSq()<.0001) edge.crossVectors(Math.abs(plane.y)<.94?up:offset.set(1,0,0),plane);
      edge.normalize();
      lastPart=part;
      const event:CutEvent={swingId:++swingId,attack:'slashR',planeNormal:plane.clone(),point:contact.clone(),
        edgeDir:edge.clone(),from:from.clone(),speed:velocity};
      const shield=kit.spec.role==='shield' && !wreck.broken;
      const armourBroken=kit.spec.size==='big' && !wreck.broken && part!=='core';
      if (armourBroken) {
        wreck.unplate(kit,body,event,seed);
        rig.gesture.broken=true;
      } else wreck.sever(kit,body,event,part,seed,respond);
      if (respond) impact.accept({enemyId:0,part,killed:!armourBroken,armourBroken,event},kit.spec.size,shield);
      update();
      return true;
    }
    function camera(key:Subject) {
      if (!subjects.includes(key)) return false;
      line?.hide();
      subject=key;
      body.setup(kit,location,Math.PI+heading);
      const role=kit.spec.role;
      rig.setup(role);
      const graph=rig.captured;
      const g=rig.gesture;
      g.aim.set(0,-.071,1).normalize().applyAxisAngle(up,heading);
      if (key==='gather'||key==='strike') {
        const w=graph.choose(false,0);
        graph.begin(w,w.gap);
        graph.play.seek(key==='gather'?w.lock:w.contact);
        graph.perform(0,body.yaw,0);
        g.aimAt.copy(location).addScaledVector(g.aim,11.4);
        g.aimAt.y+=1.631;
        g.tracking=graph.optical;
      }
      rig.animate(0,world);
      body.remember();
      rearm();
      const face=body.point('head',focus,0,.116,.03);
      body.point('waist',center,0,.317,.042);
      let lens=45;
      if (key==='face') {
        look.copy(face).add(offset.set(.018,.004,-.008).applyAxisAngle(up,heading));
        offset.set(.413,.019,.554);
      } else if (key==='hand') {
        body.point('wrist_L',look,.001,-.031,.018);
        offset.set(.63,.217,.416);
      } else if (key==='dorsal') {
        body.point('waist',look,0,.189,-.116);
        offset.set(-.939,.198,-1.973);lens=35.31;
      } else if (key==='portrait') {
        look.copy(location).add(offset.set(-.091,.773,.214).applyAxisAngle(up,heading));
        offset.set(.287,-.134,3.416);lens=36.7;
      } else if (key==='ankle') {
        body.point('ankle_L',look,0,.127,.037);
        offset.set(.484,.106,.759);lens=39;
      } else if (key==='waist') {
        body.point('waist',look,0,.08,.037);
        offset.set(.673,.126,.848);lens=41;
      } else if (key==='bust') {
        look.lerpVectors(face,center,.5);
        offset.set(.217,.011,1.559);
      } else if (key==='fight') {
        look.lerpVectors(face,center,.5).add(offset.set(-.078,-.104,0).applyAxisAngle(up,heading));
        offset.set(.063,.093,1.493);lens=24.31;
      } else if (key==='burst') {
        look.copy(location).add(offset.set(.044,.985,.087).applyAxisAngle(up,heading));
        offset.set(-.283,.111,2.87);lens=28.07;
      } else if (key==='cutaway') {
        body.point('waist',look,.017,.247,.026);
        offset.set(-.387,.073,1.161);lens=28.32;
      } else if (key==='section') {
        body.point('waist',look,.091,.029,.011);
        offset.set(.122,.519,.68);lens=39.41;
      } else if (key==='crown') {
        body.point('head',look,.021,.108,.029);
        offset.set(.077,-.057,.948);lens=28.91;
      } else if (key==='ground') {
        look.copy(location).add(offset.set(.193,.533,-.237).applyAxisAngle(up,heading));
        offset.set(.566,.018,2.131);lens=26.38;
      } else if (key==='stance'||key==='gather'||key==='strike') {
        look.copy(location).add(offset.set(0,.841,.069).multiplyScalar(body.size).applyAxisAngle(up,heading));
        offset.set(.237,-.087,3.516).multiplyScalar(body.size);lens=35.337;
      } else if (key==='challenge') {
        look.copy(location).add(offset.set(.011,1.113,.121).multiplyScalar(body.size).applyAxisAngle(up,heading));
        offset.set(-.731,.029,2.366).multiplyScalar(body.size);lens=28.71;
      } else if (key==='relay') {
        if ('shield' in body.index) body.point('shield',look,0,.012,.113);
        else if ('projector' in body.index) body.point('projector',look,-.033,-.091,.018);
        else body.point('elbow_R',look,-.056,-.197,.011);
        offset.set(.431,.19,1.417).multiplyScalar(body.size);lens=28.351;
      } else if (key==='voltage') {
        look.copy(location).add(offset.set(.003,1.062,.11).multiplyScalar(body.size).applyAxisAngle(up,heading));
        offset.set(.441,.032,2.855).multiplyScalar(body.size);lens=28.02;
      } else if (key==='back') {
        look.copy(location).add(offset.set(0,1.23,0).multiplyScalar(body.size));
        offset.set(-.894,.073,-1.997).multiplyScalar(body.size);lens=34.211;
      } else {
        look.copy(location).add(offset.set(0,1.03,0));
        offset.set(0,.59,1.93);lens=14.29;
      }
      offset.applyAxisAngle(up,heading).add(look);
      const fov=2*Math.atan(36*.5/(view.camera.aspect*lens))*180/Math.PI;
      view.view?.(offset.toArray(),look.toArray(),fov);
      label.textContent='K-'+kit.spec.seed+'   /   '+key.toUpperCase()+'    ·    ← →   VIEW     L   DETAIL '+detail+
        '     SPACE   CUT     R   RESET';
      return true;
    }
    camera(subject);
    // Degenerate during warm-up so both the section shader and its vertex
    // layout are compiled alongside the shell, before input becomes live.
    wreck.caps.visible=true;wreck.sections.geometry.setDrawRange(0,3);
    fields.mesh.visible=true;fields.mesh.count=1;
    for (const a of armies) for (const g of a.groups) {g.mesh.visible=true;g.geometry.instanceCount=1;}
    this.fixed=dt=>{
      clock+=dt;
      wreck.step(dt);
      const a=ctx.actions;
      const n=+a.stepPressed('next')-+a.stepPressed('previous');
      if (n) camera(subjects[(subjects.indexOf(subject)+n+subjects.length)%subjects.length]);
      if (a.stepPressed('level')) {detail=(detail+1)%army.groups.length;if (!line?.active) camera(subject);}
      if (a.stepPressed('rearm')) rearm();
      if (a.stepPressed('fracture')) {if (wreck.killed) rearm();cut();}
    };
    this.render=alpha=>update(alpha);
    this.state=()=>({
      role:kit.spec.role,joints:body.count,detail,subject,triangles:army.triangles,draws:army.draws,fields:fields.count,
      components:kit.islands.pieces.length-1,laminates:paint.surfaces.base.image.width,
      subjectAt:location.toArray(),eye:view.camera.position.toArray(),look:look.toArray(),ambient,
      fov:view.camera.fov,part:lastPart,point:contact.toArray(),plane:plane.toArray(),wreck:wreck.state(),
      lineup:line?.state()??null,arrival:{exposures,weight:appearance.weight,mixing:appearance.mixing},
    });
    this.text=()=>kit.spec.role+' / '+subject+' / LOD '+detail+', '+army.triangles+' triangles in '+army.draws+' draw.';
    this.commands={
      camera,cut,rearm,
      // An exposure rack, not arbitrary alpha values. Reuse the actual
      // production arrival envelope and both production coverage paths.
      // The pose and weather stay fixed for comparisons between stills.
      arrive:(frames=0,hz=60)=>{
        if(!line?.active||!Number.isInteger(frames)||frames<0||frames>240||
          !Number.isFinite(hz)||hz<1||hz>240) return false;
        appearance.arrive();
        exposures=frames;
        for (let i=0;i<frames;i++) appearance.render(1/hz);
        update();return true;
      },
      lineup:(tension=.13,ruler=true,distance=8.32,fov=0)=>{
        if (!line) return false;
        wreck.reset();
        line.frame(location,heading,tension,ruler,distance,fov);
        update();
        return line.state();
      },
      role:(role:Role)=>{
        const which=roles.indexOf(role);if (which<0) return false;
        army=armies[which];kit=army.kit;
        return camera(subject);
      },
      detail:(n=0)=>{
        detail=Math.max(0,Math.min(army.groups.length-1,Math.trunc(n)));
        if (!line?.active) return camera(subject);
        update();
        return true;
      },
      position:(x=1.47,z=-11.53,radians=0)=>{
        heading=radians;location.set(x,world.groundHeight(x,z,3)??0,z);
        return camera(subject);
      },
    };
  },
});
const flags={role:{type:'enum',options:[...roleNames,'heavy','swift','roster','lineup'],default:'blade'}} as const;
if (new URLSearchParams(location.search).has('audition')) {
  const {startAudition}=await import('./audition');
  await startAudition();
} else {
  await createGame({name:'NEON SHEAR',actions,flags,modules:[createWorldModule(),createVfxModule(),inspector,createPostModule()],render:bindStudio});
}

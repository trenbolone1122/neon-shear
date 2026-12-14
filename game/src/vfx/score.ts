import { Vector3 } from 'three/webgpu';
import { SLAM } from '../combat/front';
import type { Triple } from '../enemies/data';
import type { StudioView } from '../enemies/studio';
import type { VfxName,VfxParams } from '../shared/contracts';
import type { Stand,Performer } from './stand';
import type { Effects } from './index';
import { at } from '../world/blueprint';
import type { CityPhysics } from '../world/collision';
import { names } from './cues';
import { across,blueWhite,cyan,fire,rose,up,violet } from './particles';

interface Take {
  id:string;
  title:string;
  at:Triple;
  from:Triple;
  towards:Triple;
  travel:Triple;
  frames:number;
  fov:number;
  subject?:Performer;
  turn?:number;
}

/** Stage offsets are in metres. Each take runs on the same fixed step
 * as the game; an optical strike can be inspected at its real 52 ms
 * lifetime with no extended sprite or baked screen-space overlay. */
export const takes:Take[]=[
  {id:'alarm',title:'WATCH / K-19',at:[.67,0,-52.7],subject:'blade',turn:.19,
    from:[1.12,1.51,3.93],towards:[0,.797,.31],travel:[-.82,-.403,-.591],fov:34.2,frames:177},
  {id:'trace',title:'OPTICS / K-41',at:[-.94,0,-66.3],subject:'gunner',turn:.43,
    from:[-.66,1.379,3.44],towards:[.166,1.133,.77],travel:[.814,-.03,-.461],fov:36.2,frames:161},
  {id:'edge',title:'SHEAR / K-19',at:[1.13,0,-27.4],subject:'blade',turn:3.19,
    from:[.61,1.31,-2.68],towards:[0,1.042,-.031],travel:[-.846,-.121,.562],fov:35.7,frames:134},
  {id:'fluid',title:'RETURN LINES / K-19',at:[1.73,0,-27.7],subject:'blade',turn:3.42,
    from:[.381,1.291,-1.318],towards:[.018,.962,.036],travel:[-.773,-.573,-.541],fov:28.4,frames:142},
  {id:'mantle',title:'MANTLE / K-67',at:[-1.176,0,-62.57],subject:'shield',turn:.257,
    from:[1.706,1.623,3.951],towards:[.367,1.417,.716],travel:[-1.66,.126,-.484],fov:37.1,frames:155},
  {id:'core',title:'OVERLOAD / K-77',at:[.53,0,-163.44],subject:'brute',turn:3.31,
    from:[-.57,1.467,3.783],towards:[-.101,1.38,.211],travel:[1.37,.35,-.587],fov:39.7,frames:151},
  {id:'load',title:'GROUND WAVE / K-77',at:[-2.31,0,-52.5],subject:'brute',turn:.29,
    from:[2.13,.86,4.61],towards:[.187,.853,.611],travel:[-1.783,.42,-.321],fov:40,frames:153},
  {id:'prism',title:'SHATTER / SHOP GLASS',at:[16.149,4.046,4.195],
    from:[-2.735,-.196,.34],towards:[-.012,0,0],travel:[.421,.289,-.916],fov:58.4,frames:163},
  {id:'skim',title:'WATER / STORM DECK',at:[-1.19,0,-21.3],
    from:[-.337,.327,1.42],towards:[0,.154,-.069],travel:[.41,.215,-.163],fov:31.5,frames:159},
  {id:'board',title:'WALL RUN / FLOODLIGHT WELL',at:[-1.806,1.672,-84.63],
    from:[1.23,.541,1.49],towards:[.032,.158,-.47],travel:[-.05,.224,-3.13],fov:38.1,frames:132},
  {id:'wire',title:'GRAPPLE / RAILHEAD',at:[0,-13.2,-597],
    from:[.113,-4.361,9.23],towards:[0,-1.85,1.738],travel:[.546,2.363,-4.933],fov:53.7,frames:165},
  {id:'rush',title:'DASH / SAFFRON',at:[-.39,0,-210.29],
    from:[0,1.6,0],towards:[.163,1.254,-15.9],travel:[0,.17,-15.4],fov:69,frames:118},
  {id:'signal',title:'RESET / ION WHARF',at:[0,0,-5.41],
    from:[-.273,1.337,3.261],towards:[0,.921,0],travel:[.661,.274,-.713],fov:55,frames:198},
  {id:'sakura',title:'BLOSSOM / CUSTOMS SQUARE',at:[7.911,4.76,-48.5],
    from:[-5.81,-2.934,2.31],towards:[-.76,-1.463,-.131],travel:[2.361,-.456,-1.17],fov:44,frames:220},
  {id:'flutter',title:'WAKE / CUSTOMS SQUARE',at:[7.911,4.76,-48.5],
    from:[-3.997,-4.443,1.322],towards:[-2.27,-4.635,.269],travel:[.491,-.213,-1.333],fov:35,frames:209},
];
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const sat=(n:number)=>Math.max(0,Math.min(1,n));
const curve=(n:number)=>{const u=sat(n);return u*u*(3-2*u);};
const front=V(0,0,1),back=V(0,0,-1),left=V(-1,0,0);
const violetMist=V(.296,.219,.483);
const dryMist=V(.178,.42,.613);
const smoke=V(.196,.274,.374);
const lip:Triple=[0,.032,.231],reactor:Triple=[0,.008,-.076];
const mid:Triple=[0,.173,.116],waist:Triple=[0,.064,.04];

/** Optics inspection, not an alternate combat path. Every effect below is
 * submitted by name to the same two warmed sheet banks as the game. The
 * witness set is updated only on a draw with that cue alive. Incrementing
 * an invocation counter is deliberately insufficient to pass the reel. */
export class Score {
  readonly observed=new Set<VfxName>();
  private readonly ground=V();
  private readonly eye=V();
  private readonly look=V();
  private readonly travel=V();
  private readonly p=V();
  private readonly q=V();
  private readonly d=V();
  private readonly n=V();
  private readonly socket=V();
  private readonly launch=V();
  private readonly aim=V();
  private readonly plane=V();
  private readonly left=V();
  private readonly right=V();
  private readonly cuffA=V();
  private readonly cuffB=V();
  private readonly path:VfxParams={position:this.p,to:this.q,normal:this.n,direction:this.d};
  private readonly activeNames:VfxName[]=[];
  private primary=0;
  private secondary=0;
  private pairedVents=0;
  private localYaw=0;
  private cursor=0;
  private visit=0;
  frame=0;
  cycle=true;
  constructor(readonly fx:Effects,readonly stand:Stand,readonly view:StudioView) {}
  get take():Take {return takes[this.cursor];}
  begin(id:string,cycle=false):boolean {
    const cursor=takes.findIndex(t=>t.id===id);
    if (cursor<0) return false;
    this.fx.reset();
    this.cycle=cycle;
    this.cursor=cursor;
    this.frame=this.primary=this.secondary=this.pairedVents=this.localYaw=0;
    this.visit++;
    this.view.director.cutId++;
    const t=this.take;
    this.ground.fromArray(t.at);
    // Resolve against live world anchors if the seeded layout changes.
    if (id==='wire') {
      const hook=this.fx.world.grappleNodes[0];
      if (hook) this.ground.copy(hook.position);
    } else if (id==='sakura'||id==='flutter') {
      const tree=this.fx.sakura.trees.find(t=>this.p.copy(t.source.position).distanceToSquared(this.ground)<6);
      if (tree) this.ground.copy(tree.source.position);
    } else if (id==='prism') {
      // First east storefront on the q81 arcade. Use the district's actual
      // letterpress and lit glass, never a copy of a word on a sprite.
      const arcade=(this.fx.world as CityPhysics).plan.sections[81];
      this.ground.copy(at(arcade,...t.at));
      this.localYaw=arcade.yaw;
    } else if (t.subject) {
      const p=this.ground;
      p.y=this.fx.world.groundHeight(p.x,p.z,p.y+1.21)??p.y;
    }
    this.travel.fromArray(t.travel).applyAxisAngle(up,this.localYaw);
    this.stand.set(t.subject??null,this.ground,t.turn??0);
    if (id==='alarm') this.stand.preroll(74);
    if (id==='trace') this.stand.preroll(83,this.at(this.aim,.664,1.183,1.627));
    if (id==='load') this.stand.preroll(41);
    this.view.camera.fov=t.fov;
    this.view.camera.updateProjectionMatrix();
    this.camera();
    return true;
  }
  skip(delta:number):void {
    this.begin(takes[(this.cursor+delta+takes.length)%takes.length].id,this.cycle);
  }
  reset():void {
    this.observed.clear();this.visit=0;
    this.begin(takes[0].id,this.cycle);
  }
  private camera():void {
    const t=this.take;
    const blend=t.id==='rush'?.068*curve(this.frame/44)+.844*curve((this.frame-44)/23)+
      .088*curve((this.frame-61)/41):curve(this.frame/t.frames);
    this.eye.fromArray(t.from).applyAxisAngle(up,this.localYaw).add(this.ground).addScaledVector(this.travel,blend);
    this.look.fromArray(t.towards).applyAxisAngle(up,this.localYaw).add(this.ground);
    if (t.id==='rush'||t.id==='board') this.look.addScaledVector(this.travel,blend);
    const camera=this.view.camera;
    camera.position.copy(this.eye);
    camera.lookAt(this.look);camera.updateMatrixWorld();
  }
  private at(out:Vector3,x:number,y:number,z:number):Vector3 {
    return out.set(x,y,z).applyAxisAngle(up,this.localYaw).add(this.ground);
  }
  private alarm(f:number,dt:number):void {
    this.stand.advance(dt);
    this.stand.socket('edge',this.socket);
    const fx=this.fx;
    if (f===2) fx.emit('enemySpawnWarp',{position:this.p.copy(this.stand.body.foot).addScaledVector(up,.023),
      direction:across,scale:1.148});
    if (f>=10&&f<74) {
      this.p.copy(this.stand.footprint);this.q.copy(this.socket);
      this.d.set(.226,0,.971);this.n.copy(up);
      this.path.scale=1.055;this.path.duration=.536;this.path.strength=1;
      if (f===10) this.primary=fx.emit('attackWarning',this.path);else fx.follow(this.primary,this.path);
    }
    if (this.stand.contact) {
      this.stand.socket('wrist_R',this.p);
      fx.emit('slashArc',{position:this.p,to:this.socket,
        direction:this.d.set(-.273,0,1),normal:this.n.set(.187,1,.066),scale:1.314});
      fx.emit('electricArc',{position:this.socket,to:this.p,tint:rose,scale:.731});
    }
  }
  private trace(f:number,dt:number):void {
    const fx=this.fx;
    this.stand.advance(dt);
    this.stand.socket('projector',this.socket);
    this.at(this.aim,.664,1.183,1.627);
    this.d.subVectors(this.aim,this.socket).normalize();
    if (f<=82) {
      this.p.copy(this.socket);
      this.n.copy(up);
      this.path.strength=1.09;
      this.path.duration=.623;
      this.path.scale=1.161;
      this.at(this.q,-.231+curve(f/62)*.956,.014,1.345);
      if (f===2) this.primary=fx.emit('searchBeam',this.path);
      if (f>2) fx.follow(this.primary,this.path);
      this.q.copy(this.aim);this.n.copy(front);
      this.path.duration=.453;
      if (f===29) this.secondary=fx.emit('laserTelegraph',this.path);
      if (f>29) fx.follow(this.secondary,this.path);
    }
    if (this.stand.contact) {
      this.launch.copy(this.socket);
      fx.emit('muzzleFlash',{position:this.launch,direction:this.d,scale:1.373});
      fx.emit('bulletTracer',{position:this.launch,to:this.aim,scale:1.411,duration:.096});
    }
    if (f===94) {
      fx.emit('deflectRing',{position:this.aim,normal:this.n.set(.19,.117,.974),direction:across});
      fx.emit('bulletTracer',{position:this.aim,to:this.launch,tint:cyan,scale:1.363,duration:.082});
    }
  }
  private edge(f:number,dt:number):void {
    const fx=this.fx;
    this.stand.advance(dt);
    if (f<=25) this.stand.socket('waist',this.socket,mid);
    if (f>=3&&f<45) {
      const u=curve((f-3)/41);
      const theta=-1.363+u*2.49;
      this.at(this.p,.533-.877*u,1.368-.637*u,-.99-.067*Math.cos(theta));
      this.d.set(-Math.sin(theta),-.347*Math.sin(theta),Math.cos(theta)).normalize();
      this.q.copy(this.p).addScaledVector(this.d,1.08);
      this.n.set(-.342,.948,.016);
      this.path.duration=.053;this.path.strength=1;this.path.scale=1;
      if (f===23) this.primary=fx.emit('bladeTrail',this.path);
      else if (f>23) fx.follow(this.primary,this.path);
      fx.drive('bladeTrail',this.path,true);
    }
    if (f===25) {
      const event=this.stand.release('waist',this.socket,[-.342,.948,.016]);
      const point=this.p.copy(this.socket).addScaledVector(back,.061);
      const params={position:point,direction:event.edgeDir,normal:event.planeNormal};
      fx.emit('bladeSparks',params);fx.emit('cutFlash',params);
      fx.emit('cutSeam',params);fx.emit('glitchKill',params);
      fx.emit('electricArc',{...params,to:this.q.copy(point).addScaledVector(left,.749).addScaledVector(up,.256)});
      fx.emit('electricArc',{...params,to:this.q.copy(point).addScaledVector(across,.511).addScaledVector(up,.381),
        tint:rose,strength:.663,scale:.791});
    }
  }
  private fluid(f:number,dt:number):void {
    this.stand.advance(dt);
    if (f!==12) return;
    this.stand.socket('waist',this.socket,waist);
    this.stand.release('waist',this.socket,[.317,.873,-.116]);
    const p=this.p.copy(this.socket).addScaledVector(back,.077);
    const fx=this.fx;
    fx.emit('limbSever',{position:p,direction:across,normal:up,scale:.774});
    fx.emit('oilSpray',{position:p,normal:this.n.set(.45,-.713,-.33),
      direction:this.d.set(.926,.23,-.13),scale:1.17});
    fx.emit('coolantSpray',{position:p,normal:up,direction:this.d.set(-.93,.409,-.133),scale:1.229});
    fx.emit('debrisSmoke',{position:p,normal:up,tint:smoke,scale:.891});
  }
  private mantle(f:number,dt:number):void {
    this.stand.advance(dt);
    if (f!==6&&f!==43) return;
    const fx=this.fx;
    this.stand.socket('shield',this.socket,lip);
    const p=this.p.copy(this.socket).addScaledVector(front,.116);
    const n=this.n.set(.391,.011,.921);
    if (f===6) {
      fx.emit('shieldHit',{position:p,normal:n,direction:across,scale:1.144});
    } else {
      this.stand.release('shield',this.socket,[.143,.857,.219],true);
      fx.emit('shieldBreak',{position:p,normal:n,direction:this.d.set(.91,-.213,.017),scale:1.194});
    }
  }
  private core(f:number,dt:number):void {
    this.stand.advance(dt);
    if (f!==21) return;
    this.stand.socket('core',this.socket,reactor);
    this.stand.release('core',this.socket,[.487,.943,.213]);
    const hit={position:this.socket,direction:across,normal:front,scale:1.192};
    this.fx.emit('coreBurst',hit);this.fx.emit('bigKillShock',hit);
  }
  private load(f:number,dt:number):void {
    this.stand.advance(dt);
    const fx=this.fx;
    const rig=this.stand;
    rig.socket('hammer',this.right);
    rig.socket('grab',this.left);
    this.d.set(Math.sin(this.take.turn??0),0,Math.cos(this.take.turn??0));
    if (f===1) {
      fx.discharge.begin(0);
      fx.emit('attackWarning',{position:rig.footprint,scale:SLAM.reach,tint:SLAM.palette,
        direction:this.d,duration:40/120});
    }
    if (f<41) fx.discharge.brace(0,this.right,this.left,.68+curve(f/40)*.652);
    if (rig.contact) {
      const wet=(point:Vector3)=>{
        const h=fx.world.groundHeight(point.x,point.z,rig.body.foot.y+.384);
        if(h===null||Math.abs(point.y-h)>.135) throw Error('Hand contact missed optical deck');
        point.y=h+.008;
        return fx.world.groundWetness?.(point.x,point.z)??0;
      };
      fx.discharge.slam(0,this.right,this.left,this.d,wet(this.right),wet(this.left));
    }
    if (f>=41&&f<65) {
      rig.socket('wrist_R',this.cuffA);
      rig.socket('wrist_L',this.cuffB);
      fx.discharge.compression(0,this.right,this.cuffA,this.left,this.cuffB);
    }
    if (f===75) {
      this.at(this.p,.863,.164,1.026);
      fx.emit('explosion',{position:this.p,direction:across,normal:up,scale:1.142});
      fx.emit('embers',{position:this.p,normal:up,tint:fire,scale:1.79});
    }
  }
  private prism(f:number):void {
    const fx=this.fx;
    // Only interference, glints and moving chips. All readable signs
    // belong to the district's vetted, pre-baked CJK atlas.
    if (f===1||f===17||f===25) {
      fx.emit('hologramFlicker',{position:this.at(this.p,-.171,.13,.112),tint:f===17?rose:cyan,
        strength:1.182,scale:1.931});
    }
    if (f===36) {
      const p=this.at(this.p,-.157,.087,.187);
      const d=this.d.set(-.593,.361,.483).applyAxisAngle(up,this.localYaw);
      const n=this.n.set(-.91,.18,.28).normalize().applyAxisAngle(up,this.localYaw);
      fx.emit('neonShatter',{position:p,direction:d,normal:n,strength:1.18,scale:1.753});
      fx.emit('glassShatter',{position:p,direction:d,normal:n,scale:1.617});
    }
  }
  private skim(f:number):void {
    const fx=this.fx;
    if (f===1) {
      // Count the two accepted foreground jets separately. Independently
      // scheduled district valves may fire in the same exposure.
      const left=fx.emit('steamVent',{position:this.at(this.p,-.479,.035,-.452),normal:up,tint:dryMist,scale:1.022});
      const right=fx.emit('steamVent',{position:this.at(this.p,.724,.038,-.473),normal:up,tint:violetMist,scale:.974});
      this.pairedVents=+(left>0)+ +(right>0&&left!==right);
    }
    if (f===31) {
      fx.emit('landingDust',{position:this.at(this.p,-.27,.052,0),scale:1.169,tint:smoke});
      fx.emit('rainSplash',{position:this.p,normal:up,scale:1.482});
    }
    if (f>=32&&f<=75) {
      const u=(f-32)/43;
      this.at(this.p,-.32+.796*u,.033,.098-.373*u);
      this.d.set(-.517,.348,.47);this.n.copy(up);
      this.path.strength=1.25;this.path.scale=1.201;this.path.duration=.269;
      fx.drive('surfSpray',this.path,f<75);
      if (f%7===4) fx.emit('rainSplash',{position:this.p,scale:.811,normal:up});
    }
  }
  private board(f:number):void {
    if (f<2||f>106) return;
    this.at(this.p,0,.213*Math.sin(.033*f),.973-.051*f);
    this.d.set(.196,.73,.991);this.n.copy(across);
    this.path.scale=1.317;this.path.strength=1.073;this.path.duration=.347;
    this.fx.drive('wallRunSparks',this.path,f<106);
    if (f===5||f===47||f===79) this.fx.emit('bladeSparks',{position:this.p,direction:this.d,
      normal:this.n,strength:.716,scale:.76});
  }
  private wire(f:number):void {
    if (f<13||f>131) return;
    this.p.copy(this.eye);this.p.x-=.499;this.p.z-=.555;this.p.y-=.396;
    this.q.lerpVectors(this.p,this.ground,curve((f-13)/17));
    this.n.copy(front);this.d.subVectors(this.q,this.p).normalize();
    this.path.scale=1.178;this.path.duration=.234;this.path.strength=1;
    this.fx.drive('grappleBeam',this.path,f<131);
    if (f===30) this.fx.emit('bladeSparks',{position:this.ground,normal:front,direction:across,
      scale:.971,strength:.991,tint:cyan});
  }
  private rush(f:number):void {
    if (f===16) this.fx.pulseScreen({slowMoTint:.976,desaturate:.443,chromatic:.271},.047,.125,.123);
    if (f===44) {
      this.p.copy(this.eye);
      this.q.copy(this.p).addScaledVector(back,12);
      this.fx.emit('dashStreak',{position:this.p,to:this.q,direction:back});
      this.fx.emit('speedLines',{position:this.p});
    }
  }
  private rebuild(f:number):void {
    const fx=this.fx;
    if (f===2) fx.emit('checkpointPulse',{position:this.at(this.p,0,.067,0),normal:up,direction:across});
    if (f===79) fx.emit('glitchDeath',{position:this.at(this.p,0,1.11,1.534),normal:front,scale:1.31});
    if (f===114) {
      fx.emit('respawnRebuild',{position:this.at(this.p,0,.037,0),direction:across,scale:1.316});
      fx.emit('electricArc',{position:this.at(this.p,-.284,.341,0),to:this.at(this.q,.417,1.477,0),
        tint:blueWhite,duration:.132,strength:.79,scale:.73});
    }
  }
  private blossom(f:number,ground:boolean):void {
    // Continuous fall comes from the identical district emitter used in
    // index.html. Move a wake through the real boughs and the carpet,
    // never instantiate a second tree or a screen-aligned overlay.
    if (f!==(ground?58:79)) return;
    this.at(this.p,-2.31,-3.17,3.676);
    this.at(this.q,-2.29,-3.41,-5.74);
    this.d.subVectors(this.q,this.p).normalize();
    this.fx.sakura.wake('dash',this.p,this.q,this.d,ground?1.113:1.296);
  }
  step(dt:number):void {
    if (this.frame>=this.take.frames&&this.cycle) this.skip(1);
    ++this.frame;this.camera();
    const f=this.frame;
    switch (this.take.id) {
      case 'alarm':this.alarm(f,dt);break;
      case 'trace':this.trace(f,dt);break;
      case 'edge':this.edge(f,dt);break;
      case 'fluid':this.fluid(f,dt);break;
      case 'mantle':this.mantle(f,dt);break;
      case 'core':this.core(f,dt);break;
      case 'load':this.load(f,dt);break;
      case 'prism':this.prism(f);break;
      case 'skim':this.skim(f);break;
      case 'board':this.board(f);break;
      case 'wire':this.wire(f);break;
      case 'rush':this.rush(f);break;
      case 'signal':this.rebuild(f);break;
      case 'sakura':this.blossom(f,false);break;
      case 'flutter':this.blossom(f,true);break;
    }
  }
  draw(alpha:number):void {
    this.stand.present(alpha);
    this.activeNames.length=0;
    for (let i=0;i<this.fx.active;i++) {
      const e=this.fx.emitters[i];
      if (!this.activeNames.includes(e.name)) this.activeNames.push(e.name);
      this.observed.add(e.name);
    }
    if (this.fx.path.samples>=2) {
      this.observed.add('bladeTrail');
      if (!this.activeNames.includes('bladeTrail')) this.activeNames.push('bladeTrail');
    }
  }
  state() {
    return {take:this.take.id,frame:this.frame,visit:this.visit,cycle:this.cycle,pairedVents:this.pairedVents,
      unassignedSteam:this.fx.counts.steamVent-this.pairedVents-this.fx.ambient.valvePulses,
      active:[...this.activeNames],observed:this.observed.size,total:names.length,
      missing:names.filter(name=>!this.observed.has(name)),
      eye:this.eye.toArray(),look:this.look.toArray(),origin:this.ground.toArray(),actor:this.stand.state()};
  }
}

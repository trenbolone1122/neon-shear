import * as T from 'three/webgpu';
import type { Rng } from 'kiln-engine';
import { Brush } from './brushes';
import { PlasmaPath } from './ribbons';
import { Stroke,type Sheets } from './sheets';
import { across,amber,blueWhite,carbon,cold,cyan,fire,fwd,ivory,rose,rust,signalRed,up,violet,
  type Kind,type Spray } from './particles';
import type { Vec3,VfxName,VfxParams } from '../shared/contracts';
import type { ScreenSignal } from '../post/signal';
import { LOCK_ON,frontRadius } from '../combat/front';

/** Defaults in real scene scale. Durations intentionally differ between
 * the luminous head, the larger optical echo and the ballistic debris. */
export const cue={
  bladeTrail:[.161,cyan],bladeSparks:[.127,fire],cutFlash:[.052,blueWhite],cutSeam:[.243,rust],
  oilSpray:[.617,carbon],coolantSpray:[.58,cyan],electricArc:[.193,cyan],limbSever:[.226,fire],
  coreBurst:[.366,signalRed],bigKillShock:[.427,blueWhite],debrisSmoke:[.573,cold],
  deflectRing:[.277,blueWhite],bulletTracer:[.113,signalRed],muzzleFlash:[.097,rust],
  laserTelegraph:[LOCK_ON.warn,rose],dashStreak:[.246,cyan],speedLines:[.276,blueWhite],
  wallRunSparks:[.238,fire],surfSpray:[.269,blueWhite],landingDust:[.436,cold],
  grappleBeam:[.23,cyan],glitchKill:[.191,cyan],glitchDeath:[.346,signalRed],
  respawnRebuild:[.457,cyan],checkpointPulse:[.682,cyan],hologramFlicker:[.311,cyan],
  neonShatter:[.362,rose],glassShatter:[.317,blueWhite],steamVent:[1.57,cold],
  rainSplash:[.34,blueWhite],embers:[.871,fire],shieldBreak:[.381,violet],
  enemySpawnWarp:[.479,signalRed],slashArc:[.243,signalRed],explosion:[.536,fire],
  shieldHit:[.246,amber],groundSlam:[.481,rust],attackWarning:[.74,signalRed],searchBeam:[.873,signalRed],
  petalFall:[3.68,new T.Vector3(1,.536,.667)],petalBurst:[1.77,new T.Vector3(1,.376,.586)],
} as const satisfies Record<VfxName,readonly [number,T.Vector3]>;
export const names=Object.keys(cue) as VfxName[];
const V=()=>new T.Vector3();
const loop=Math.PI*2;
const zero=V();
const hash=(x:number)=>{
  let v=Math.imul(x^(x>>>16),0x7feb352d);
  v=Math.imul(v^(v>>>15),0x846ca68b);
  return ((v^(v>>>16))>>>0)/4294967296;
};
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const rise=(age:number)=>1-(1-age)**2;
const closing=(LOCK_ON.warn-LOCK_ON.lock)/LOCK_ON.warn;

/** Normalized opening of the rotating sight. Approaches zero with
 * zero angular velocity at exactly the end of the audible climb. */
export function aperture(phase:number):number {
  const u=clamp(phase/closing);
  return 1-u*u*(3-2*u);
}

export class Cue {
  readonly p=V();readonly normal=V();readonly dir=V();readonly to=V();readonly base=V();
  readonly velocity=V();readonly color=V();readonly binormal=V();readonly offset=V();
  name:VfxName='bladeTrail';
  ticket=0;driven=false;seed=0;age=0;duration=0;scale=1;gain=1;
  following=false;targeted=false;
  guardT=-1;
  brightness=0;radius=0;lampLife=0;charge=0;spends=0;
  assign(name:VfxName,p:VfxParams,ticket:number,dice:Rng):void {
    this.ticket=ticket;this.name=name;this.driven=false;this.following=false;
    this.guardT=-1;
    this.seed=dice.next();this.age=0;
    this.duration=Math.max(.008,p.duration??cue[name][0]);
    this.charge=this.spends=this.brightness=this.lampLife=this.radius=0;
    this.read(p);
  }
  read(p:VfxParams):void {
    this.p.copy(p.position);
    this.base.copy(this.p);
    this.scale=Math.min(12,Math.max(.021,p.scale??1));
    this.gain=Math.min(12,Math.max(0,p.strength??1));
    this.normal.copy(p.normal??up).normalize();
    if (this.normal.lengthSq()<.01) this.normal.copy(up);
    this.dir.copy(p.direction??fwd).normalize();
    if (this.dir.lengthSq()<.01) this.dir.copy(fwd);
    this.velocity.copy(p.velocity??zero);
    this.color.copy(p.tint??cue[this.name][1]);
    this.binormal.crossVectors(this.normal,this.dir);
    if (this.binormal.lengthSq()<.0001) this.binormal.crossVectors(this.normal,
      Math.abs(this.normal.y)>.91?across:up);
    this.binormal.normalize();
    this.targeted=!!p.to;
    if (p.to) this.to.copy(p.to);else this.to.copy(this.p).addScaledVector(this.dir,this.scale*.75);
  }
  lamp(brightness:number,life:number,radius:number):void {
    this.brightness=brightness*this.gain*this.scale;
    this.lampLife=life;this.radius=radius*Math.sqrt(this.scale);
  }
  get flux():number {
    if (!(this.brightness>0) || this.age>=this.lampLife) return 0;
    return this.brightness*(1-this.age/this.lampLife)**2;
  }
}

export class Choreography {
  private readonly a=V();private readonly b=V();private readonly c=V();private readonly d=V();
  private readonly aim=V();private readonly center=V();private readonly shade=V();
  private readonly belt=new Stroke();private readonly bolt=new PlasmaPath();
  constructor(readonly signal:ScreenSignal,readonly spray:Spray) {}
  private particles(e:Cue,kind:Kind,count:number,axis:Vec3,tone:Vec3,energy=1,width=0,size=1):void {
    this.spray.cast(kind,count,e.ticket,e.p,axis,tone,e.scale*size,e.gain*energy,
      e.velocity,e.dir,width*e.scale);
  }
  birth(e:Cue):void {
    const n=e.normal,v=e.dir,col=e.color,h=e.gain;
    const screen=this.signal;
    const throwDir=this.aim.copy(v).addScaledVector(n,.34).normalize();
    switch (e.name) {
      case 'bladeSparks':
        this.particles(e,'hot',46,throwDir,col,1,.079);
        this.particles(e,'spray',18,v,amber,1.14,.144);
        this.particles(e,'fleck',14,n,ivory,.63,.068);
        e.lamp(2.56,.106,2.43);
        break;
      case 'cutFlash':
        this.particles(e,'fleck',8,n,blueWhite,1.08,.046,.531);
        e.lamp(1.67,.047,2.134);
        screen.shock(e.p,.217*h,.183);
        break;
      case 'cutSeam':
        this.particles(e,'slag',16,n,rust,.74,.116);
        break;
      case 'oilSpray':
        this.particles(e,'oil',47,throwDir,col,.894,.183);
        this.particles(e,'oil',18,n,col,.934,.087,.64);
        break;
      case 'coolantSpray':
        this.particles(e,'coolant',68,throwDir,col,1,.17);
        this.particles(e,'spray',17,n,col,.72,.043,.683);
        this.particles(e,'fog',6,throwDir,col,.19,.066,.597);
        break;
      case 'electricArc':
        this.particles(e,'fleck',6,v,col,.758,.024);
        e.lamp(.67,.127,1.76);break;
      case 'limbSever':
        this.particles(e,'tile',17,n,ivory,1,.086);
        this.particles(e,'ash',31,v,carbon,1,.15);
        this.particles(e,'smoke',6,n,cold,.79,.112);
        this.particles(e,'ember',8,throwDir,rust,.739,.081,.587);
        break;
      case 'coreBurst':
        this.particles(e,'hot',37,v,rust,1.143,.133);
        this.particles(e,'slag',29,n,fire,1.34,.063);
        this.particles(e,'tile',12,n,ivory,1,.092);
        this.particles(e,'ember',14,n,rose,.814,.146);
        this.particles(e,'smoke',9,throwDir,cold,.69,.137);
        e.lamp(2.831,.144,3.41);break;
      case 'bigKillShock':
        this.particles(e,'hot',43,n,fire,.878,.172);
        this.particles(e,'fleck',24,v,blueWhite,.746,.166);
        screen.shock(e.p,.889*h,.347);
        screen.pulse({radialBlur:.53*h,chromatic:.538*h,glitch:.294*h,vignette:.49*h},.013,.034,.23);
        e.lamp(5.24,.178,5.16);break;
      case 'debrisSmoke':
        this.particles(e,'smoke',13,n,col,1,.127);this.particles(e,'ash',7,n,carbon,.72,.064);
        break;
      case 'deflectRing':
        this.particles(e,'hot',28,throwDir,cyan,.944,.063);
        this.particles(e,'fleck',9,n,ivory,1.34);
        screen.shock(e.p,.519*h,.247);
        screen.pulse({chromatic:.531*h,glitch:.221*h,scanlines:.421*h},.003,.02,.118);
        e.lamp(5.41,.107,2.964);break;
      case 'muzzleFlash':
        this.particles(e,'hot',9,v,col,.813,.019,.519);
        this.particles(e,'smoke',3,v,cold,.69,0,.41);
        e.lamp(6.57,.092,2.914);break;
      case 'dashStreak':
        this.particles(e,'spray',24,v,col,.81,.145);
        screen.pulse({speedLines:.996*h,radialBlur:.857*h,chromatic:.476*h,glitch:.137*h,
          vignette:.34*h},.016,.094,.159);
        break;
      case 'speedLines':screen.pulse({speedLines:.97*h,radialBlur:.721*h},.023,.1,.234);break;
      case 'wallRunSparks':this.particles(e,'shower',7,n,col,.857,.093,.706);break;
      case 'surfSpray':
        this.particles(e,'water',9,throwDir,col,.821,.11);this.particles(e,'fog',2,n,col,.264,.09,.64);break;
      case 'landingDust':
        this.particles(e,'fog',13,n,col,.83,.107);
        this.particles(e,'water',34,n,blueWhite,.6,.231);this.particles(e,'ash',11,n,carbon,.711,.09);break;
      case 'glitchKill':
        screen.pulse({glitch:.443*h,chromatic:.526*h,scanlines:.458*h,datamosh:.137*h,vignette:.31*h,
          radialBlur:.143*h},.006,.019,.064);
        break;
      case 'glitchDeath':
        screen.pulse({glitch:.934*h,chromatic:.987*h,scanlines:.977*h,datamosh:.833*h,damageFlash:.936*h,
          desaturate:.596*h,radialBlur:.671*h,vignette:.815*h},.011,.067,.177);
        screen.shock(e.p,.831,.284);break;
      case 'respawnRebuild':
        screen.pulse({glitch:.443*h,chromatic:.5*h,scanlines:.739*h,datamosh:.296*h,
          slowMoTint:.611*h,desaturate:.422*h},.004,.021,.154);
        this.particles(e,'fleck',49,n,col,.7,.421);break;
      case 'checkpointPulse':this.particles(e,'fleck',18,n,col,.738,.349);e.lamp(1.863,.272,3);break;
      case 'neonShatter':
        this.particles(e,'glass',43,n,col,1.082,.246);this.particles(e,'hot',34,v,col,.889,.271);
        this.particles(e,'fleck',15,n,blueWhite,.879,.199);e.lamp(3.44,.134,3.21);break;
      case 'glassShatter':
        this.particles(e,'glass',72,n,col,.834,.319);
        this.particles(e,'fleck',18,v,blueWhite,.87,.241);this.particles(e,'fog',6,n,cold,.47,.261);break;
      case 'steamVent':this.particles(e,'steam',5,n,col,.85,.149);break;
      case 'rainSplash':this.particles(e,'water',9,n,col,.72,.053,.71);break;
      case 'embers':this.particles(e,'ember',16,n,col,.819,.17);break;
      case 'shieldBreak':
        this.particles(e,'glass',47,n,col,1.037,.461);this.particles(e,'hot',37,v,cyan,.92,.257);
        this.particles(e,'fleck',31,n,violet,.94,.273);this.particles(e,'smoke',7,v,cold,.493,.24);
        screen.shock(e.p,.762*h);screen.pulse({glitch:.31*h,chromatic:.411*h,scanlines:.538*h},.004,.024,.193);
        e.lamp(5.763,.19,3.577);break;
      case 'enemySpawnWarp':this.particles(e,'ember',24,n,col,.761,.258);
        e.lamp(2.593,.327,2.42);break;
      case 'explosion':
        this.particles(e,'hot',136,n,col,1.227,.107);this.particles(e,'ember',47,n,rust,1.164,.114);
        this.particles(e,'slag',37,v,fire,1.33,.173);this.particles(e,'ash',34,n,carbon,1,.179);
        this.particles(e,'smoke',29,n,cold,1.17,.25,1.73);
        screen.shock(e.p,.733*h,.39);e.lamp(13.8,.274,6.5);break;
      case 'shieldHit':
        this.particles(e,'spray',34,n,col,1.31,.138);
        this.particles(e,'fleck',17,v,amber,.963,.07);e.lamp(3.613,.118,2.614);break;
      case 'groundSlam':
        this.particles(e,'hot',57,n,col,1.27,.133);this.particles(e,'ash',47,n,carbon,1.1,.157);
        this.particles(e,'fog',17,n,cold,1,.214,1.44);screen.shock(e.p,.589*h,.329);
        e.lamp(7.3,.183,4.884);break;
      case 'hologramFlicker':case 'attackWarning':case 'searchBeam':case 'grappleBeam':case 'slashArc':
      case 'laserTelegraph':case 'bulletTracer':case 'bladeTrail':
      case 'petalFall':case 'petalBurst':break;
    }
  }
  advance(e:Cue,dt:number):void {
    if (!e.driven) e.p.addScaledVector(e.velocity,dt);
    const rate=e.name==='steamVent'?6.63:e.name==='wallRunSparks'?91:
      e.name==='surfSpray'?121:e.name==='cutSeam'?38:e.name==='embers'?18:
      e.name==='grappleBeam'?18:0;
    if (!rate) return;
    e.charge+=dt*rate;
    const n=Math.floor(e.charge);
    if (n===0) return;
    e.charge-=n;e.spends+=n;
    if (e.name==='steamVent') this.particles(e,'steam',n,e.normal,e.color,.86,.087);
    else if (e.name==='wallRunSparks') this.particles(e,'hot',n,e.dir,e.color,.85,.04,.603);
    else if (e.name==='surfSpray') this.particles(e,'water',n,e.normal,e.color,.95,.09,.653);
    else if (e.name==='cutSeam') this.particles(e,'spray',n,e.normal,e.color,.79,.12,.514);
    else if (e.name==='embers') this.particles(e,'ember',n,e.normal,e.color,.7,.149);
    else if (e.name==='grappleBeam') this.spray.cast('fleck',n,e.ticket,e.to,e.normal,e.color,e.scale*.53,e.gain*.638);
  }
  private breaks(s:Sheets,e:Cue,count:number,radius:number,normal:boolean):void {
    const age=e.age/e.duration;
    const n=normal?e.normal:s.up;
    const amp=e.gain*(1-age);
    const key=Math.floor(e.seed*16771)+Math.floor(age*9)*517;
    for (let i=0;i<count;i++) {
      const q=key+i*447;
      const x=(hash(q+1)-.5)*radius*2;
      const y=(hash(q+2)-.5)*radius*2;
      const width=(.01+.17*hash(q+3)**2)*e.scale;
      const thick=(.0011+.011*hash(q+4)**2)*e.scale;
      this.a.copy(e.p).addScaledVector(n,y).addScaledVector(s.right,x)
        .addScaledVector(e.binormal,(hash(q+5)-.5)*radius);
      this.b.copy(this.a).addScaledVector(s.right,width);
      s.line(this.a,this.b,thick,thick,Brush.Digit,i%4===0?rose:e.color,amp*(.27+hash(q+6)),age,e.seed);
    }
  }
  private shock(s:Sheets,e:Cue,r:number,w:number,amplitude:number,age:number):void {
    this.belt.arc(s,e.p,e.normal,e.dir,r,w,0,loop,Brush.Pulse,e.color,amplitude*(1-age),age,e.seed);
    this.belt.arc(s,e.p,e.normal,e.dir,r*.781,w*.294,.73,4.11,Brush.Warning,
      blueWhite,amplitude*(1-age)*.676,age,e.seed);
  }
  /** Three physical shutters rotating around the *same* moving optical
   * axis as the warning line. They close at the last tracked sample and
   * keep their angle through the fixed-aim window. A player looking down
   * the axis sees the aperture even when the projection of the beam is
   * only a few pixels long. Nothing here is drawn over solid cover. */
  private sight(e:Cue,s:Sheets,u:number):void {
    const open=aperture(u),charge=1-open;
    const locked=clamp((u-closing)/(1-closing));
    const at=e.p,col=e.color,seed=e.seed,z=e.scale;
    const distance=s.eye.distanceTo(at);
    const reach=Math.min(1.59,.771+distance*.037);
    const size=z*reach;
    const power=e.gain*(.927+charge*.273);
    const glint=(locked>0?1.147+.211*Math.sin(locked*7.14):.214+charge*.626);
    if (open>.0001) {
      s.line(at,e.to,(.028+.037*open)*z,(.071+.613*open)*z,Brush.Fan,col,
        power*Math.sqrt(open)*.917,u,seed);
    }
    const width=(.021+.037*open)*z;
    s.line(at,e.to,width,width*.793,Brush.Warning,col,
      power*(.843+.143*open*Math.sin(47*u)),u,seed);
    s.line(at,e.to,(.0041+.0038*open)*z,(.0058+.0041*open)*z,Brush.Plasma,col,
      power*(.423+.711*charge+.316*locked),u,seed);
    const centre=this.center.copy(at).addScaledVector(e.dir,.041*z);
    const r=(.079+.175*open)*size;
    const phase=charge*1.671+seed*loop;
    this.aim.crossVectors(e.dir,Math.abs(e.dir.y)>.91?across:up).normalize();
    this.d.crossVectors(e.dir,this.aim);
    for (let j=0;j<3;j++) {
      const lo=phase+j*loop/3;
      const hi=lo+.869+.878*charge;
      this.belt.arc(s,centre,e.dir,this.aim,r,(.015+.009*charge)*size,lo,hi,
        Brush.Pulse,col,power*(.981+.187*charge),u,seed);
      this.a.copy(this.aim).multiplyScalar(Math.cos(lo)).addScaledVector(this.d,Math.sin(lo));
      this.b.copy(centre).addScaledVector(this.a,r-.012*size);
      this.c.copy(centre).addScaledVector(this.a,r+(.038+.036*open)*size);
      s.line(this.b,this.c,.0097*size,.0051*size,Brush.Plasma,col,power*1.27,u,seed);
    }
    s.card(centre,(.151-.069*charge)*size,(.169-.079*charge)*size,u,Brush.Coal,col,
      power*(.939+charge*1.731),u,seed);
    s.card(centre,.417*size,.052*size,.017,Brush.Diffraction,col,power*glint,u,seed);
    this.belt.arc(s,e.to,e.normal,e.dir,z*(.048+.196*open),z*.022,0,loop,Brush.Warning,
      col,power,u,seed);
  }
  render(e:Cue,s:Sheets,solid:Sheets):void {
    const u=e.driven?0:clamp(e.age/e.duration);
    const age=e.driven?(e.age*.78)%1:u;
    const energy=e.gain;
    const m=energy*(1-u);
    const z=e.scale;
    const col=e.color,at=e.p;
    const seed=e.seed;
    switch (e.name) {
      case 'bladeTrail':
        s.line(at,e.to,.0038*z,.023*z,Brush.Plasma,col,m,age,seed);
        break;
      case 'cutFlash':
        s.card(at,1.319*z,.098*z,Math.atan2(e.dir.dot(s.up),e.dir.dot(s.right)),
          Brush.Diffraction,col,m*m*4.04,age,seed);
        s.card(at,.167*z,.162*z,.97,Brush.Coal,ivory,m*1.162,age,seed);break;
      case 'cutSeam':
        this.a.copy(at).addScaledVector(e.dir,-z*.253);
        this.b.copy(at).addScaledVector(e.dir,z*.317);
        s.line(this.a,this.b,.0041*z,.0111*z,Brush.Arc,col,m*.581,age,seed,.137);break;
      case 'electricArc':
        if (e.guardT>=0) {
          // This is the contact itself, not loose exhaust. Keep a clear
          // main spine, a short rose afterglow on the incoming edge and
          // one white contact pin. Do not jitter the terminal vertices.
          this.bolt.arc(s,at,e.to,.0128*z,m*1.781,col,u,seed,.041,true);
          s.line(at,e.to,.018*z,.011*z,Brush.Plasma,blueWhite,m*m*.657,u,seed);
          s.card(at,.119*z,.117*z,seed,Brush.Glint,rose,m*1.513,u,seed);
          s.card(e.to,.066*z,.077*z,seed,Brush.Glint,ivory,m*1.721,u,seed);
        } else this.bolt.arc(s,at,e.to,.017*z,m*1.548,col,u,seed,.177,true);
        break;
      case 'coreBurst':case 'explosion':
        this.center.copy(at).addScaledVector(up,u*.216*z);
        for (let i=0;i<6;i++) {
          const j=seed*37583+i*11;
          this.a.copy(this.center).addScaledVector(e.normal,(hash(j)-.5)*.218*z)
            .addScaledVector(e.binormal,(hash(j+1)-.5)*.34*z);
          const r=z*(e.name==='explosion'?.438:.044)*(1+.776*rise(u))*(.6+.56*hash(j+2));
          s.card(this.a,r,r*.96,u*4,Brush.Blob,i<3?fire:col,m*m*1.486,age,seed+i*.1);
        }
        s.card(at,1.147*z,(e.name==='explosion'?.223:.079)*z,.094,Brush.Diffraction,col,m*m*m*2.34,age,seed);
        if (e.name==='explosion') this.shock(s,e,2.311*z*rise(u),.127*z,energy*.81,u);
        break;
      case 'bigKillShock':this.shock(s,e,1.87*z*rise(u),.081*z,energy*1.127,u);break;
      case 'deflectRing':case 'shieldHit':
        this.shock(s,e,(.079+.514*rise(u))*z,.043*z,energy*1.49,u);
        s.card(at,.89*z,.14*z,.227,Brush.Diffraction,col,m*m*2.61,age,seed);break;
      case 'bulletTracer':
        // Live projectiles already carry a full measured history in their
        // tail/head pair. Interpolating again makes a near miss look like
        // a hit half a metre in front of the visible pulse. Only standalone
        // signals sweep from one authored endpoint to the other over time.
        if (e.following) {
          this.a.copy(at);this.b.copy(e.to);
        } else {
          this.a.lerpVectors(at,e.to,Math.max(0,u*1.31-.731));
          this.b.lerpVectors(at,e.to,Math.min(1,u*3.12+.37));
        }
        s.line(this.a,this.b,.0066*z,.0203*z,Brush.Plasma,col,energy*1.88,age,seed);
        s.card(this.b,.143*z,.147*z,1.771,Brush.Coal,col,(e.following?energy:m)*1.983,age,seed);break;
      case 'muzzleFlash':
        this.a.copy(at).addScaledVector(e.dir,z*(.541-.226*u));
        s.line(at,this.a,.089*z,.0043*z,Brush.Plasma,col,m*3.419,age,seed);
        this.aim.crossVectors(e.binormal,e.dir).normalize();
        for (let j=0;j<5;j++) {
          const theta=(j/5+seed)*loop;
          const span=z*(.053+.092*hash(j+seed*499));
          this.b.copy(at).addScaledVector(e.dir,z*(.126+.178*hash(j*61+seed*97)))
            .addScaledVector(e.binormal,Math.sin(theta)*span).addScaledVector(this.aim,Math.cos(theta)*span);
          s.line(at,this.b,.032*z,.002*z,Brush.Plasma,col,m*m*1.65,age,seed);
        }
        s.card(at,.173*z,.178*z,seed*3,Brush.Coal,amber,m*2.74,age,seed);
        s.card(at,.579*z,.167*z,.131,Brush.Diffraction,col,m*4.103,age,seed);break;
      case 'laserTelegraph':this.sight(e,s,u);break;
      case 'dashStreak':
        for (let i=0;i<11;i++) {
          const k=seed*3383+i*73;
          const angle=hash(k)*loop;
          this.a.copy(at).addScaledVector(s.right,.431*Math.cos(angle)).addScaledVector(s.up,.51*Math.sin(angle));
          this.b.copy(e.to).addScaledVector(s.right,.617*Math.cos(angle)).addScaledVector(s.up,.632*Math.sin(angle));
          s.line(this.a,this.b,.0019*z,.023*z,Brush.Needle,i%5?col:ivory,m*.697,age,seed+i*.013);
        }
        break;
      case 'grappleBeam':
        this.bolt.arc(s,at,e.to,.0251*z,energy*1.157,col,age,seed,.024,false);
        s.line(at,e.to,.052*z,.052*z,Brush.Warning,blueWhite,energy*.638,age,seed);
        s.card(e.to,.271*z,.191*z,1.191,Brush.Glint,col,energy*2.137,age,seed);break;
      case 'glitchKill':this.breaks(s,e,27,.374*z,false);break;
      case 'glitchDeath':this.breaks(s,e,49,.719*z,false);break;
      case 'respawnRebuild':case 'checkpointPulse':case 'enemySpawnWarp':
        this.a.copy(at).addScaledVector(up,u*1.971*z);
        this.belt.arc(s,this.a,up,across,(.611-.191*u)*z,.031*z,0,loop,Brush.Pulse,col,m*1.341,age,seed);
        this.shock(s,e,(.134+.792*rise(u))*z,.044*z,energy*.872,u);
        if (e.name!=='checkpointPulse') this.breaks(s,e,31,.94*z,true);
        break;
      case 'hologramFlicker':this.breaks(s,e,17,.425*z,false);break;
      case 'rainSplash':solid.card(at,z*.14*rise(u),z*.14*rise(u),0,Brush.Ripple,col,m*.729,age,seed,e.normal);break;
      case 'shieldBreak':
        this.shock(s,e,(.281+.773*rise(u))*z,.061*z,energy*1.54,u);
        for (let i=0;i<3;i++) {
          this.a.copy(at).addScaledVector(e.dir,(i-1)*.533*z).addScaledVector(e.binormal,(.22+i*.11)*z);
          this.b.copy(at).addScaledVector(e.dir,(1-i)*.491*z).addScaledVector(e.binormal,(-.42+i*.06)*z);
          this.bolt.arc(s,this.a,this.b,z*.0149,m*1.381,col,age,seed+i*.251,.198,true);
        }
        this.breaks(s,e,37,.661*z,false);break;
      case 'slashArc':
        if (e.targeted) {
          // A live actor carries a pair of measured edge trails in the
          // shared discharge bank. Only add light at the current edge;
          // an unrelated, flat arc across the player's face lies about
          // the actual leading point, especially in a descending leap.
          s.line(at,e.to,.019*z,.003*z,Brush.Plasma,col,m*1.218,age,seed);
          s.card(at,z*.164,z*.046,-.173,Brush.Diffraction,col,m*1.62,age,seed);
          break;
        }
        this.belt.arc(s,at,e.normal,e.dir,z,.451*z,-1.377+u*1.182,1.296+u*.868,
          Brush.Edge,col,energy*1.447,u,seed);break;
      case 'groundSlam':
        this.shock(s,e,frontRadius(e.age,z),.113*Math.sqrt(z),energy*1.144,u);
        solid.card(at,z*(.181+1.272*rise(u)),z*(.181+1.272*rise(u)),0,Brush.Ripple,
          col,m*.653,age,seed,e.normal);break;
      case 'attackWarning': {
        this.belt.arc(s,at,e.normal,e.dir,z,.066*z,0,loop,Brush.Warning,col,energy*1.371,age,seed);
        this.belt.arc(s,at,e.normal,e.dir,(1-u*.991)*z,.023*z,0,loop,Brush.Pulse,col,energy,age,seed);
        // The perimeter moves out of frame at close range. The independent
        // discharge travels with the physical emitter, visible through a
        // low viewing angle. It has no depth override and won't show an
        // enemy through a wall. Narrow diffraction grows into a glint.
        if (e.targeted) {
          const stock=.113+.837*rise(u);
          const flare=energy*stock*(.884+.116*Math.sin(33.2*u+seed*1.76));
          const size=.77+.27*z;
          s.card(e.to,.33*size,.021*size,.157,Brush.Diffraction,col,flare*2.32,age,seed);
          s.card(e.to,.084*size,.109*size,-.692,Brush.Glint,amber,flare*2.033,age,seed);
          if (u>.49) {
            const ring=(.226-.177*rise((u-.49)/.51))*size;
            this.aim.crossVectors(s.right,s.up);
            this.belt.arc(s,e.to,this.aim,s.right,ring,.009*size,u*4.31,u*4.31+2.054,
              Brush.Warning,col,flare*.781,age,seed);
          }
        }
        break;
      }
      case 'searchBeam':
        s.line(at,e.to,.042*z,(.712-.638*rise(u))*z,Brush.Fan,col,energy*.781,age,seed);
        s.line(at,e.to,.004*z,.006*z,Brush.Plasma,col,energy*(.213+u*u*.928),age,seed);
        this.belt.arc(s,e.to,e.normal,e.dir,(.657-.553*rise(u))*z,.021*z,0,loop,Brush.Warning,
          col,energy*.743,age,seed);break;
      case 'bladeSparks':case 'oilSpray':case 'coolantSpray':case 'limbSever':case 'debrisSmoke':
      case 'surfSpray':case 'wallRunSparks':case 'speedLines':case 'landingDust':case 'steamVent':
      case 'embers':case 'glassShatter':case 'neonShatter':case 'petalFall':case 'petalBurst':break;
    }
  }
}

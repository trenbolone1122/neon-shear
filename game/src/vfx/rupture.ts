import { Vector3 } from 'three/webgpu';
import type { GameEvents,Vec3,VfxName,VfxParams } from '../shared/contracts';
import { amber,blueWhite,carbon,cold,cyan,fire,fwd,ivory,rose,rust,up,violet,type Kind,type Spray } from './particles';
import type { Sakura } from './petals';

type Broken=GameEvents['world:break'];
type Book=(name:VfxName,p:VfxParams)=>number;
const wood=new Vector3(.486,.233,.104);
const powder=new Vector3(.537,.427,.267);
const brick=new Vector3(.61,.197,.097);
const sage=new Vector3(.174,.387,.141);
const bottle=new Vector3(.297,.932,.643);
const petals=new Vector3(.986,.432,.631);

/** World owns the unique cut and removes its prop. This response only
 * owns the material carried away by the edge. An ordinary bag cannot
 * turn into glass or detonate; only a power bank or relay has enough
 * charge for a flash, and even that is cosmetic, not a damage event. */
export class Rupture {
  private readonly tangent=new Vector3();
  private readonly launch=new Vector3();
  private readonly end=new Vector3();
  private readonly point=new Vector3();
  private readonly pins:VfxParams={position:this.point,direction:this.tangent,normal:this.launch};
  readonly ledger=new Map<string,number>();
  constructor(private readonly book:Book,private readonly spray:Spray,private readonly sakura:Sakura) {}
  private play(n:VfxName,size:number,strength:number,tint?:Vec3):void {
    const p=this.pins;
    p.scale=size;p.strength=strength;p.tint=tint;p.to=undefined;
    p.normal=n==='steamVent'?up:this.launch;
    if (n==='electricArc') {
      this.end.copy(this.point).addScaledVector(this.tangent,size*.543);
      this.end.y+=size*.374;
      p.to=this.end;
    }
    this.book(n,p);
  }
  private fragments(kind:Kind,count:number,color:Vec3,scale:number,breadth:number):void {
    this.spray.cast(kind,count,0,this.point,this.launch,color,scale,.963,undefined,this.tangent,breadth);
  }
  dispatch(cut:Broken,tangent:Vec3=fwd):void {
    this.point.copy(cut.at);
    this.tangent.copy(tangent).normalize();
    if (this.tangent.lengthSq()<.01) this.tangent.copy(fwd);
    this.launch.copy(this.tangent).multiplyScalar(.741).addScaledVector(up,.661).normalize();
    const name=cut.propType??cut.material??cut.kind;
    this.ledger.set(name,(this.ledger.get(name)??0)+1);
    switch (cut.propType) {
      case 'carryCase':
        this.fragments('tile',19,carbon,1.217,.261);
        this.fragments('tile',8,ivory,.716,.218);
        this.play('debrisSmoke',.592,.481,cold);
        this.play('bladeSparks',.371,.684,amber);
        return;
      case 'pallet':
        this.fragments('tile',32,wood,1.378,.561);
        this.fragments('ash',26,powder,1.197,.379);
        this.play('debrisSmoke',1.081,.55,powder);
        return;
      case 'cask':
        this.play('bladeSparks',.803,.777,fire);
        this.play('oilSpray',1.369,1.091);
        this.fragments('tile',8,carbon,.877,.137);
        return;
      case 'sack':
        this.fragments('ash',49,carbon,1.234,.296);
        this.fragments('ash',22,powder,.686,.246);
        this.play('debrisSmoke',.918,.574,powder);
        return;
      case 'skip':
        this.play('bladeSparks',1.167,.896,fire);
        this.fragments('tile',22,cold,1.246,.433);
        this.fragments('ash',33,carbon,1.331,.454);
        return;
      case 'neonStand':
        this.play('neonShatter',1.178,1.043,rose);
        this.play('hologramFlicker',1.612,.973,rose);
        this.play('electricArc',1.246,.927,violet);
        return;
      case 'tubeRail':
        this.play('neonShatter',.83,.907,cyan);
        this.play('electricArc',1.544,1.143,blueWhite);
        return;
      case 'paperLight':
        this.play('embers',.86,.853,amber);
        this.fragments('ash',24,brick,1.231,.226);
        this.fragments('ash',12,ivory,1.326,.207);
        return;
      case 'gardenLantern':
        this.play('glassShatter',.657,.874,amber);
        this.play('embers',.43,.682,fire);
        this.fragments('tile',13,carbon,.713,.131);
        return;
      case 'counterGlass':
        this.play('glassShatter',1.432,1.126);
        this.fragments('glass',32,blueWhite,.533,.612);
        return;
      case 'bottleRack':
        this.play('glassShatter',.893,.881,bottle);
        this.fragments('glass',32,amber,.591,.48);
        this.fragments('water',48,bottle,.874,.27);
        return;
      case 'cooler':
        this.play('glassShatter',1.062,.936);
        this.play('coolantSpray',1.219,.936,bottle);
        this.play('steamVent',.663,.548,blueWhite);
        return;
      case 'chargePort':
        this.play('electricArc',1.47,1.134,cyan);
        this.play('explosion',.649,.864,fire);
        this.play('neonShatter',.619,.837,cyan);
        return;
      case 'junction':
        this.play('electricArc',1.374,.934);
        this.play('bladeSparks',.707,.927);
        this.play('embers',.533,.767,amber);
        return;
      case 'dropLamp':
        this.play('glassShatter',.617,.836);
        this.play('electricArc',.681,.847,blueWhite);
        this.fragments('shower',33,fire,.675,.189);
        return;
      case 'powerLead':
        this.play('electricArc',1.673,1.193,violet);
        this.fragments('shower',23,amber,.814,.233);
        return;
      case 'relayDrone':
        this.play('explosion',.578,.723,rust);
        this.play('electricArc',.871,.89,violet);
        this.play('oilSpray',.481,.791);
        this.fragments('tile',21,ivory,.762,.24);
        return;
      case 'steamRiser':
        this.play('bladeSparks',.56,.743);
        this.play('steamVent',1.947,1.213,blueWhite);
        this.fragments('water',39,blueWhite,.673,.063);
        return;
      case 'grocer':
        this.fragments('tile',17,wood,.987,.488);
        this.fragments('ash',34,sage,1.416,.377);
        this.fragments('water',23,sage,.782,.126);
        this.play('debrisSmoke',.666,.518,powder);
        return;
      case 'flowerPot':
        this.fragments('tile',21,brick,.973,.147);
        this.fragments('ash',19,sage,1.347,.172);
        this.play('debrisSmoke',.472,.728,wood);
        this.book('petalBurst',{position:this.point,direction:this.tangent,scale:.667,strength:.577,tint:petals});
        return;
      case 'cherryBough':
        this.fragments('tile',14,wood,.876,.327);
        this.fragments('ash',12,sage,.823,.446);
        this.sakura.split(this.point,this.tangent);
        return;
    }
    // The material is also honoured on older levels with no prop tag
    // or a later fixture which has not yet received an authored profile.
    if (cut.kind==='sign'||cut.material==='neon') this.play('neonShatter',.946,.91);
    else if (cut.kind==='glass'||cut.material==='glass') this.play('glassShatter',.917,.967);
    else if (cut.material==='energy') this.play('electricArc',1.317,.861);
    else if (cut.material==='metal'||cut.kind==='pipe'||cut.kind==='rail') this.play('bladeSparks',.817,.867);
    else if (cut.kind==='water'||cut.material==='wetAsphalt') this.play('rainSplash',.927,1);
    else {
      this.fragments('tile',18,cut.material==='plastic'?carbon:cold,.911,.226);
      this.play('debrisSmoke',.653,.684);
    }
  }
}

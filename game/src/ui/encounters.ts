import type {EnemySpawn,GameEvents} from '../shared/contracts';
import {sourceBearing} from '../player/response';
import type {Traversal} from '../player/traversal';

type Gate=GameEvents['world:gate'];
type Wound=GameEvents['enemy:hit'];
type Stage=Gate['state']|'none';

/** The director can retire a patrol and borrow that slot for another
 * actor. Count authored IDs rather than resident slots or the number of
 * times an opponent appears in a kill feed. An early interception is
 * still a casualty when the runner subsequently crosses the trigger. */
export class EncounterReadout {
  private readonly ownership=new Map<number,number>();
  private readonly initial=new Map<number,number>();
  private readonly eliminated=new Set<number>();
  private readonly gates=new Map<number,Gate['state']>();
  private readonly opened=new Set<number>();
  private readonly unlocked=new Set<number>();
  active=-1;
  remaining=0;
  gate=-1;
  phase:Stage='none';
  gateUntil=0;
  impactUntil=0;
  bearing=0;
  damage=0;
  hitCount=0;
  lastActor=-1;
  lastIntent:Wound['intent']|''='';
  starts=0;
  clears=0;
  retries=0;
  relocks=0;
  constructor(spawns:readonly EnemySpawn[]) {
    for (const spawn of spawns) {
      this.ownership.set(spawn.id,spawn.encounter);
      this.initial.set(spawn.encounter,(this.initial.get(spawn.encounter)??0)+1);
    }
  }

  reset():void {
    this.gates.clear();
    this.opened.clear();
    this.unlocked.clear();
    this.eliminated.clear();
    this.gate=this.active=this.lastActor=-1;
    this.phase='none';
    this.gateUntil=this.impactUntil=this.bearing=this.damage=this.hitCount=0;
    this.remaining=this.starts=this.clears=this.relocks=this.retries=0;
    this.lastIntent='';
  }

  start(id:number,final:boolean):void {
    this.starts++;
    this.active=id;
    this.gate=final?-1:id;
    this.phase=final?'none':this.gates.get(id)??'locked';
    this.remaining=this.initial.get(id)??0;
    for (const enemy of this.eliminated) if (this.ownership.get(enemy)===id) this.remaining--;
    this.gateUntil=0;
  }

  down(enemy:number):void {
    if (this.eliminated.has(enemy)) return;
    this.eliminated.add(enemy);
    if (this.active>=0&&this.ownership.get(enemy)===this.active) this.remaining=Math.max(0,this.remaining-1);
  }

  clear(id:number):void {
    this.clears++;
    if (id===this.active) {this.active=-1;this.remaining=0;}
  }

  resume(cleared:readonly number[],final:number|undefined):void {
    this.reset();
    this.clears=cleared.length;
    for (const id of cleared) {
      if (id===final) continue;
      this.gates.set(id,'open');
      this.opened.add(id);
      this.unlocked.add(id);
    }
  }

  retry():void {
    if (this.active>=0) {
      for (const id of this.eliminated) {
        if (this.ownership.get(id)===this.active) this.eliminated.delete(id);
      }
      this.retries++;
    }
    this.remaining=this.impactUntil=this.gateUntil=this.damage=0;
    this.active=this.gate=-1;
    this.phase='none';
  }

  /** Gate rebuilds elsewhere in the district must not steal the HUD.
   * An opening may be nested inside the clear event or arrive later. */
  exit({encounter:id,state}:Gate,now:number):boolean {
    const prior=this.gates.get(id);
    this.gates.set(id,state);
    if (state==='locked') {
      if (prior&&prior!=='locked') this.relocks++;
      this.unlocked.delete(id);
      this.opened.delete(id);
    } else if (state==='opening') this.unlocked.add(id);
    else this.opened.add(id);
    if (id!==this.active&&id!==this.gate) return false;
    this.gate=id;
    this.phase=state;
    this.gateUntil=state==='open'?now+1.56:state==='opening'?now+2.1:0;
    return prior!==state;
  }

  contact(hit:Wound,move:Traversal,now:number):void {
    this.hitCount++;
    this.impactUntil=now+.287;
    this.bearing=sourceBearing(hit.dir,move);
    this.lastIntent=hit.intent;
    this.lastActor=hit.enemyId;
    this.damage=hit.damage;
  }

  line(now:number):string {
    if (this.active>=0) {
      const count=String(this.remaining).padStart(2,'0');
      return (this.phase==='none'?'Dynamo':'Exit locked')+'  /  '+count+' left';
    }
    if (now>=this.gateUntil) return '';
    return this.phase==='opening'?'Exit opening':this.phase==='open'?'Exit open':'';
  }

  state(now:number) {
    return {arena:this.active,left:this.remaining,phase:this.phase,gate:this.gate,
      starts:this.starts,clears:this.clears,open:[...this.opened],opening:[...this.unlocked],
      relocks:this.relocks,retries:this.retries,label:this.line(now),
      hit:{visible:now<this.impactUntil,bearing:this.bearing,from:this.lastActor,
        intent:this.lastIntent,damage:this.damage,count:this.hitCount}};
  }
}

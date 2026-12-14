import type {MotionDeck} from './motion';

/**
 * Full geometry is mandatory from the first inspection request until
 * THREE entire distinct draws have had no inspection weight at all.
 * The fourth such draw may switch to PLAY, irrespective of movement.
 * Repeated draws of an identical fixed sample don't use up the hold.
 * No clock, input state, combat logic or texture residency changes here.
 */
export class PlayGate {
  private inspection=false;
  private lastReady=-1;
  stableDraws=0;
  weight=0;

  select(deck:MotionDeck,alpha:number):boolean {
    this.weight=deck.inspectionWeight(alpha);
    if(this.weight!==0||deck.clip.kind==='inspection'){
      this.inspection=true;
      this.stableDraws=0;
      this.lastReady=-1;
    }else if(this.inspection&&deck.poseStamp!==this.lastReady){
      this.lastReady=deck.poseStamp;
      if(++this.stableDraws>=4)this.inspection=false;
    }
    return !this.inspection;
  }
}

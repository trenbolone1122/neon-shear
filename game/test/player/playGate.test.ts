import {describe,expect,it} from 'vitest';
import {MotionDeck,inspectNames} from '../../src/viewmodel/motion';
import {PlayGate} from '../../src/viewmodel/playGate';
import {testAtlas} from './atlas';

const atlas=testAtlas(),dt=1/120;
function ready() {
  const deck=new MotionDeck(atlas,'idle'),gate=new PlayGate();
  expect(gate.select(deck,1)).toBe(true);
  return {deck,gate};
}

describe('first-person composition: retain the full rig through an inspection exit',()=>{
  it('chooses the original on the very first request, even at zero incoming weight',()=>{
    for(const name of inspectNames) {
      const {deck,gate}=ready();
      deck.play(name,.085);
      expect(deck.inspectionWeight(1)).toBe(0);
      expect(gate.select(deck,0)).toBe(false);
      deck.advance(.085);
      expect(deck.inspectionWeight(1)).toBe(1);
      expect(gate.select(deck,1)).toBe(false);
    }
  });

  it('does not take the visible blend from the wrong end of a fixed step',()=>{
    const deck=new MotionDeck(atlas,'inspectStudy'),gate=new PlayGate();
    expect(gate.select(deck,1)).toBe(false);
    deck.play('skate',.1);
    deck.advance(.1);
    expect(deck.mix).toBe(1);
    expect(deck.inspectionWeight(0)).toBe(1);
    expect(deck.inspectionWeight(.25)).toBe(.75);
    expect(deck.inspectionWeight(.99998)).toBeGreaterThan(0);
    expect(gate.select(deck,.99998)).toBe(false);
    expect(gate.stableDraws).toBe(0);
    expect(deck.inspectionWeight(.99999)).toBe(0);
    expect(deck.inspectionWeight(1)).toBe(0);
  });

  it('keeps the residual of an interrupted blend even after a second interruption',()=>{
    const deck=new MotionDeck(atlas,'inspectOrbit'),gate=new PlayGate();
    deck.play('skate',.1);
    deck.advance(.05);
    expect(deck.inspectionWeight(1)).toBe(.5);
    deck.play('slashL',.08);
    expect(deck.inspectionWeight(0)).toBe(.5);
    deck.advance(.04);
    expect(deck.inspectionWeight(1)).toBe(.25);
    deck.play('idle',.2);
    deck.advance(.1);
    expect(deck.inspectionWeight(1)).toBe(.125);
    expect(gate.select(deck,.4)).toBe(false);
    expect(gate.stableDraws).toBe(0);
  });

  it('holds three complete draws, then switches while already sprinting or attacking',()=>{
    for(const movement of ['skate','slashL','idle']){
      const {deck,gate}=ready();
      deck.play('inspectFlourish',0);
      expect(gate.select(deck,.5)).toBe(false);
      deck.play(movement,.1);
      deck.advance(.1);
      for(let draw=1;draw<=4;draw++){
        deck.advance(dt);
        expect(deck.inspectionWeight(.5)).toBe(0);
        expect(gate.select(deck,.5)).toBe(draw===4);
        // Pauses, duplicate renders and readbacks cannot pay off
        // outstanding clean draws on one fixed sample.
        deck.advance(0);
        for(let repeat=0;repeat<7;repeat++){
          expect(gate.select(deck,1)).toBe(draw===4);
          expect(gate.stableDraws).toBe(draw);
        }
      }
      expect(deck.name).toBe(movement);
    }
  });

  it('restarts the clean window on a new inspection and treats seek as a complete sample',()=>{
    const {deck,gate}=ready();
    deck.play('inspectStudy',0);
    expect(gate.select(deck,.7)).toBe(false);
    deck.play('idle',0);
    deck.advance(dt);
    expect(gate.select(deck,.25)).toBe(false);
    expect(gate.stableDraws).toBe(1);
    deck.play('inspectOrbit',.2);
    expect(gate.select(deck,.5)).toBe(false);
    expect(gate.stableDraws).toBe(0);
    deck.seek(1.25);
    expect(deck.inspectionWeight(0)).toBe(1);
    deck.play('slashL',.3);
    deck.seek(.15);
    expect(deck.inspectionWeight(0)).toBe(0);
    expect(deck.inspectionWeight(1)).toBe(0);
    expect(gate.select(deck,0)).toBe(false);
  });
});

import {createGame} from 'kiln-engine';
import {actions,settings,controlPorts,createInputModule} from './input';
import {createPlayerModule,teleportPlayer,type Seat} from './player';
import {createWorldModule} from './world';
import {createVfxModule} from './vfx';
import {createEnemyModule} from './enemies';
import {createPostModule} from './post';
import {createInterface} from './ui';
import {attachLoading} from './ui/loading';
import {createShearView} from './viewmodel/render';

const seat:Seat={pilot:null,input:controlPorts()};
// The DOM already exists before the engine imports. The only owner of
// the percentage bar remains Kiln; the second line counts real payloads.
let loading:ReturnType<typeof attachLoading>|undefined=attachLoading(document);

/** Input is latched before the district advances the only Rapier world.
 * The runner then advances the body and the sampled edge. The effects
 * pool exists before a sentry can subscribe or request its first cue.
 * AI, post and visor all read the same tick. No module owns its own loop. */
await createGame({
  name:'NEON SHEAR',
  seed:'sluice',
  flags:{confirmSoftware:{type:'bool',help:'Show the software notice in manual audit mode'}},
  fixedDt:1/120,
  maxSteps:12,
  settings,
  actions,
  onAssetProgress:progress=>loading?.update(progress),
  onReady:ctx=>loading?.ready(ctx.assets.progress()),
  modules:[
    createInputModule(seat.input),
    createWorldModule({teleport:teleportPlayer}),
    createPlayerModule(seat),
    createVfxModule(),
    createEnemyModule(),
    createPostModule(),
    createInterface(seat),
  ],
  render:ctx=>createShearView(ctx,false),
}).finally(()=>{
  // Streaming can continue after title. Never write to or retain an
  // offscreen loading panel; failed boots leave Kiln's own error visible.
  loading?.dispose();
  loading=undefined;
});

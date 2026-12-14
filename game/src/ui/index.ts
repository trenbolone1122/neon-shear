import {defineModule,type Screen} from 'kiln-engine';
import type {Context,View} from '../viewmodel/render';
import type {Seat} from '../player';
import {element,Preferences,attachTouch} from './controls';
import {two,chronometer} from './navigation';
import {Visor} from './visor';
import {readQuality} from '../perf/quality';
import {elapsedMs} from '../perf/elapsed';
import {EntryProgress} from './entry';
import {restoreGates} from '../world';
import {clearedEncounters,restoreEncounters} from '../enemies';

/** Keep keyboard, pointer, pad, touch and manual drive on the same menu
 * path. Latching a pause in fixed() would make resume impossible because
 * Kiln intentionally suspends that phase whenever a modal is open. */
export function createInterface(seat:Seat) {
  return defineModule<Context>({
    name:'ui',requires:['input','player','enemies'],
    init(ctx) {
      const pilot=seat.pilot;
      if (!pilot) throw new Error('The player must be seated before starting the visor.');
      const {screens,scope,raw}=ctx;
      const prefs=new Preferences(ctx);
      const touch=attachTouch(ctx);
      const title:Screen={name:'title',element:element('front'),onBack:()=>false};
      const arrival=new EntryProgress({
        start:element<HTMLButtonElement>('start'),brief:element('entry-progress'),
      },()=>ctx.modules.get('enemies').commands?.arena(0),elapsedMs);
      const showTitle=()=>{
        arrival.update(false,false);
        screens.push(title);
      };
      const pause:Screen={name:'pause',element:element('pause-screen')};
      const options:Screen={name:'options',element:element('options')};
      const result:Screen={name:'finish',element:element('finish'),onBack:()=>false};
      const recovered:Screen={name:'graphics',element:element('graphics-resumed'),onBack:()=>false};
      const graphics=(ctx.render as View).graphics;
      const visor=new Visor(ctx,pilot,seat,prefs,()=>{
        element('result').textContent=chronometer(visor.time)+'    /    '+visor.count+' down    /    '+
          pilot.deaths+' falls    /    '+visor.streak+' longest chain';
        screens.clear();
        screens.push(result);
      });
      let lastUnlock=-10;
      let blocked=false;
      let lastPad=0;
      let toggles=0;
      let starts=0;
      const on=(id:string,fn:()=>void)=>scope.listen(element(id),'click',()=>{
        if (ctx.harness.ready&&!prefs.listening) fn();
      });
      const leave=()=>{
        if (prefs.listening) return false;
        if (screens.top===options) screens.pop();
        if (screens.depth) screens.clear();
        ctx.events.emit('input:look',{});
        return true;
      };
      const enter=()=>{
        if (screens.top!==title||!arrival.canStart) return false;
        starts++;
        pilot.restart();
        visor.reset();
        return leave();
      };
      const stop=()=>{
        if (screens.depth||!ctx.harness.ready) return false;
        element('at-gate').textContent='Gate '+two(pilot.checkpoint.id+1);
        screens.push(pause);
        toggles++;
        return true;
      };
      const recover=()=>{
        if (screens.top!==pause) return false;
        pilot.retry();
        return leave();
      };
      const reset=()=>{
        if (prefs.listening) return false;
        ctx.modules.get('world').commands?.resetProps();
        ctx.modules.reset();
        starts++;
        return leave();
      };
      const preferences=(section:'tune'|'keys'='tune')=>{
        if (screens.top===result||prefs.listening) return false;
        if (!screens.depth) stop();
        if (screens.top!==options) screens.push(options);
        prefs.choose(section);
        return true;
      };
      const back=()=>{
        if (prefs.listening) return false;
        if (screens.top===recovered) return leave();
        if (screens.top===options) {
          ctx.settings.save();
          screens.pop();
          return true;
        }
        if (screens.top===pause) return leave();
        if (screens.top===result||screens.top===title) return false;
        return stop();
      };

      on('start',enter);
      on('resume',leave);
      on('resume-graphics',leave);
      on('resume-gate',recover);
      on('start-over',reset);
      on('again',reset);
      on('open-options',()=>preferences());
      on('open-settings',()=>preferences());
      on('close-options',back);
      scope.add(screens.onChange(({top})=>{
        if (top===title) arrival.focusOnReveal();
        touch?.setVisible(!top);
        visor.draw();
      }),'ui/screen');
      scope.add(ctx.events.on('input:unlock',()=>{
        // Browsers may use Escape to leave pointer lock without sending
        // the game a keydown. Some deliver both events for one press.
        if (screens.depth||ctx.flags.manual) return;
        lastUnlock=ctx.loop.clock.wall;
        stop();
      }),'ui/pointer loss');
      const focus=(direction:number)=>{
        const top=screens.top?.element;
        if (!top) return;
        const enabled=Array.from(top.querySelectorAll<HTMLElement>(
          'button:not([disabled]),input:not([disabled]),select:not([disabled])'))
          .filter(el=>el.offsetParent!==null);
        const n=enabled.length;
        if (!n) return;
        const i=enabled.indexOf(document.activeElement as HTMLElement);
        const item=enabled[i<0?(direction<0?n-1:0):(i+direction+n)%n];
        item.focus({preventScroll:true});
        item.scrollIntoView({block:'nearest',behavior:'instant'});
      };
      const choose=(select:HTMLSelectElement,delta:number)=>{
        const n=select.options.length;
        if (select.disabled||n<2) return;
        select.selectedIndex=(select.selectedIndex+n+delta)%n;
        // The panel owns the setting. Route the change through its normal
        // handler so keyboard, controller, touch and pointer stay identical.
        select.dispatchEvent(new Event('change',{bubbles:true}));
      };
      const activate=()=>{
        const top=screens.top?.element;
        if (!top) return;
        // Pressing an empty part of a sheet can move focus to the body.
        // Enter and pad A should recover the primary action in the active
        // sheet, never click a stale canvas, covered or hidden control.
        if (!top.contains(document.activeElement)) focus(0);
        const item=document.activeElement;
        if (!(item instanceof HTMLElement)||!top.contains(item)) return;
        if (item instanceof HTMLSelectElement) choose(item,1);
        else item.click();
      };
      const alter=(direction:number)=>{
        const target=document.activeElement;
        if (target instanceof HTMLSelectElement) {
          choose(target,direction);
          return;
        }
        if (target instanceof HTMLInputElement&&target.type==='range') {
          if (direction<0) target.stepDown();else target.stepUp();
          target.dispatchEvent(new Event('input',{bubbles:true}));
          return;
        }
        focus(direction);
      };
      scope.listen(document,'keydown',(ev:KeyboardEvent)=>{
        if (!ctx.harness.ready||prefs.listening||ev.metaKey||ev.altKey||ev.ctrlKey) return;
        if (ev.code==='Escape'||ev.code==='KeyP') {
          ev.preventDefault();
          ev.stopPropagation();
          if (ev.repeat||ctx.loop.clock.wall-lastUnlock<.184) return;
          back();
          return;
        }
        if (!screens.depth) return;
        // Allow Tab and native range keyboard controls inside the open
        // screen; the engine's body listener otherwise reserves Tab.
        ev.stopPropagation();
        if (ev.code==='Tab'||ev.code==='ArrowUp'||ev.code==='ArrowDown') {
          ev.preventDefault();
          focus(ev.code==='ArrowUp'||ev.shiftKey?-1:1);
        } else if (ev.code==='ArrowLeft'||ev.code==='ArrowRight') {
          ev.preventDefault();
          alter(ev.code==='ArrowLeft'?-1:1);
        } else if (ev.code==='Enter'||ev.code==='Space') {
          ev.preventDefault();
          if (!ev.repeat) activate();
        }
      },true);
      const padMenu=()=>{
        const b=raw.padButtons;
        const axes=raw.padAxes;
        const mask=Number(b[0]>.5)|Number(b[1]>.5)<<1|
          Number(b[12]>.5||axes[1]<-.71)<<2|Number(b[13]>.5||axes[1]>.71)<<3|
          Number(b[14]>.5||axes[0]<-.71)<<4|Number(b[15]>.5||axes[0]>.71)<<5;
        const fresh=mask&~lastPad;
        lastPad=mask;
        if (!screens.depth||!fresh||prefs.listening) return;
        if (fresh&2) back();
        else if (fresh&1) activate();
        else if (fresh&4) focus(-1);
        else if (fresh&8) focus(1);
        else if (fresh&16) alter(-1);
        else if (fresh&32) alter(1);
      };
      this.begin=()=>{
        prefs.update();
        if (raw.padConnected) padMenu();
        if (ctx.actions.pressed('pause')&&!prefs.listening&&!blocked) {
          if (screens.top===title) enter();
          else if (screens.top===result) reset();
          else if (ctx.loop.clock.wall-lastUnlock>.184) back();
          blocked=true;
        }
        if (!ctx.actions.down('pause')) blocked=false;
        if (touch&&raw.lastDevice==='touch'&&!screens.depth&&(raw.mouseDX||raw.mouseDY)) {
          ctx.events.emit('input:touch-look',{x:raw.mouseDX,y:raw.mouseDY});
        }
        // Paused frames still publish enemy uploads. Check only after
        // consuming the previous physical input, never from fixed().
        if (!arrival.canStart&&screens.has('title'))
          arrival.update(ctx.harness.ready,screens.top===title);
      };
      this.fixed=dt=>visor.fixed(dt);
      this.render=()=>visor.draw();
      this.state=()=>({...visor.state(),screen:screens.top?.name??'run',settings:prefs.page,
        graphics:{...readQuality(),backend:(ctx.render as View).host.backend,restored:!!graphics?.resumed,
          visit:ctx.store.get('visit.applied',false)},
        listening:prefs.listening,entry:{...arrival.status},pauses:toggles,starts,paused:ctx.loop.paused});
      this.text=()=>screens.top?'Open: '+screens.names.join(' / '):visor.hiddenHud?'Clean capture':
        visor.guide.sector+' / '+chronometer(visor.time)+'. '+visor.guide.message;
      this.commands={
        pause:stop,play:enter,resume:()=>screens.top===pause&&leave(),retry:recover,
        preferences,back,restart:reset,hud:(value=true)=>visor.show(!!value),
        title:()=>{
          if (screens.depth) return false;
          pilot.deck.play('idle',0,.71);
          showTitle();
          return true;
        },
      };
      this.reset=()=>visor.reset();
      const record=graphics?.pending?.run;
      if (record&&graphics) {
        const district=pilot.world;
        const checkpoint=district.checkpoints.find(p=>p.id===record.checkpoint);
        const validRooms=record.cleared.every(id=>district.encounters.some(room=>room.id===id));
        const validPosts=record.down.every(id=>district.enemySpawns.some(post=>post.id===id));
        if (checkpoint&&validRooms&&validPosts&&restoreEncounters(record.cleared)) {
          if (restoreGates(record.cleared)) {
            // The drawing and physics graph already exist. Bind the
            // authored checkpoint before the first warm-up render.
            pilot.respawn(checkpoint);
            visor.resume(record);
            graphics.resumed=true;
            starts++;
          } else {
            // Symmetric rollback if a future district has a gate plan
            // incompatible with its director. Never resume half-cleared.
            restoreEncounters([]);
            restoreGates([]);
          }
        }
      }
      if (graphics) {
        graphics.capture=()=>screens.has('title')?null:visor.checkpoint(clearedEncounters());
        scope.add(()=>{graphics.capture=null;},'ui/graphics checkpoint');
      }
      if (graphics?.resumed&&!ctx.flags.manual&&!ctx.flags.nohud) {
        // A fresh document lost its previous audio/pointer gesture.
        // Pause on the restored scene; the first input explicitly
        // regains control instead of starting the district over.
        element('resume-where').textContent='Resuming at Gate '+two(pilot.checkpoint.id+1)+'.';
        screens.push(recovered);
      } else if (!graphics?.resumed&&!ctx.flags.manual&&!ctx.flags.autostart&&!ctx.flags.nohud) {
        pilot.deck.play('idle',0,.71);
        showTitle();
      } else touch?.setVisible(true);
    },
  });
}

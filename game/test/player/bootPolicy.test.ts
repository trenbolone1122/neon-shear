import {describe,it,expect} from 'vitest';
import {createStore,MemoryStorage,Settings} from 'kiln-engine';
import {settings} from '../../src/input';
import {pictures} from '../../src/perf/picture';
import {resetSelectable,resolutionRow} from '../../src/ui/controls';
import {confirmSoftware} from '../../src/ui/software';

// Use the same Settings implementation, save contract, checkbox instance,
// event targets and capture phase used by the game. Actual Chrome focus,
// input, network timing and display sizes are checked on the built game.
describe('Installed resolution policy',()=>{
  for(const tier of ['ultra','high','medium','low'] as const) {
    for(const saved of [false,true]) {
      it(tier+' preserves a stored '+String(saved)+' without a transient write',()=>{
        const store=createStore('boot-policy-test',new MemoryStorage());
        const first=new Settings(settings,store);
        first.set('autoScale',saved);
        first.set('quality','medium');
        first.set('bloom',.49);
        first.set('sensitivity',1.45);
        expect(first.save()).toBe(true);
        const current=new Settings(settings,store);
        const notifications:string[]=[];
        current.onChange(name=>notifications.push(name));
        expect(current.loadNote).toBe('loaded');
        expect(pictures[tier].adaptive).toBe(false);
        resetSelectable(current,tier);
        expect(notifications.sort()).toEqual(['bloom','quality','sensitivity']);
        expect(current.get('autoScale')).toBe(saved);
        expect(current.get('quality')).toBe('auto');
        expect(current.get('bloom')).toBe(settings.bloom.default);
        expect(current.get('sensitivity')).toBe(settings.sensitivity.default);
        expect(current.save()).toBe(true);
        const next=new Settings(settings,store);
        expect(next.all()).toEqual(current.all());
      });
    }
    it(tier+' leaves the native labelled checkbox in the row but out of navigation',()=>{
      const replaced:unknown[]=[];
      const children:unknown[]=[];
      const rowAttributes=new Map<string,string>(),attributes=new Map<string,string>();
      const row={
        setAttribute:(name:string,value:string)=>rowAttributes.set(name,value),
        replaceChild:(node:unknown,old:unknown)=>replaced.push(node,old),
      };
      const doc={createElement:(name:string)=>({
        name,append:(...nodes:unknown[])=>children.push(...nodes),
      })};
      const box={type:'checkbox',id:'kiln-set-autoScale',disabled:false,checked:false,
        ownerDocument:doc,closest:(selector:string)=>selector==='.kiln-settings-row'?row:null,
        setAttribute:(name:string,value:string)=>attributes.set(name,value)};
      resolutionRow(box as unknown as HTMLInputElement,tier);
      expect(rowAttributes.has('data-fixed-resolution')).toBe(true);
      expect(box.disabled).toBe(true);
      expect(box.checked).toBe(false);
      expect(attributes.get('aria-describedby')).toBe('resolution-policy');
      expect(replaced).toHaveLength(2);
      expect(replaced[0]).toMatchObject({name:'span',className:'fixed-resolution'});
      expect(replaced[1]).toBe(box);
      expect(children).toHaveLength(2);
      expect(children[0]).toMatchObject({id:'resolution-policy',textContent:'Fixed by quality setting'});
      expect(children[1]).toBe(box);
    });
  }
  it('does not silently decorate an arbitrary element',()=>{
    const box={type:'text',closest:()=>null};
    expect(()=>resolutionRow(box as unknown as HTMLInputElement,'high')).toThrow(/resolution row/);
  });
});

function warning() {
  const win=new EventTarget();
  let active:EventTarget|null=null;
  const control=(id:string,hidden:boolean)=>{
    const el=Object.assign(new EventTarget(),{
      id,hidden,focus:()=>{active=el;},blur:()=>{if(active===el)active=null;},
    });
    return el;
  };
  const progress=control('progress',false);
  const covered=control('optional',true);
  const panel=control('software-notice',true);
  const button=control('software-continue',false);
  const attributes=new Map<string,string>();
  const root=Object.assign(control('kiln-boot',false),{
    setAttribute:(name:string,value:string)=>attributes.set(name,value),
    querySelectorAll:()=>[progress,covered],
  });
  const doc={
    getElementById:(id:string)=>[root,panel,button].find(el=>el.id===id)??null,
    defaultView:win,get activeElement(){return active;},
  } as unknown as Document;
  function key(code:string,mods:Partial<KeyboardEvent>={}) {
    const event=Object.assign(new Event('keydown',{cancelable:true}),{code,repeat:false,...mods});
    win.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return {doc,button,panel,progress,covered,attributes,key};
}
describe('Software warning and explicit consent',()=>{
  it('starts on the instructions and ignores Enter, Space and key repeat',async()=>{
    const {doc,button,panel,progress,covered,attributes,key}=warning();
    let visits=0;
    const done=confirmSoftware(doc).then(()=>visits++);
    expect(doc.activeElement).toBe(panel);
    expect(panel.hidden).toBe(false);
    expect(progress.hidden).toBe(true);
    expect(covered.hidden).toBe(true);
    expect(attributes.get('aria-busy')).toBe('false');
    expect(key('Enter')).toBe(true);
    expect(key('Space')).toBe(true);
    expect(key('Tab',{repeat:true})).toBe(true);
    expect(key('Tab',{shiftKey:true})).toBe(false);
    expect(doc.activeElement).toBe(panel);
    expect(key('Tab')).toBe(true);
    expect(doc.activeElement).toBe(button);
    expect(key('Enter',{repeat:true})).toBe(true);
    expect(key('Space',{repeat:true})).toBe(true);
    expect(key('Enter',{ctrlKey:true})).toBe(false);
    await Promise.resolve();
    expect(visits).toBe(0);
    expect(panel.hidden).toBe(false);
    expect(key('Enter')).toBe(true);
    await done;
    expect(visits).toBe(1);
    expect(panel.hidden).toBe(true);
    expect(progress.hidden).toBe(false);
    expect(covered.hidden).toBe(true);
    expect(attributes.get('aria-busy')).toBe('true');
    expect(doc.activeElement).toBeNull();
    button.focus();
    expect(key('Space')).toBe(false);
    button.dispatchEvent(new Event('click'));
    expect(doc.activeElement).toBe(button);
    expect(visits).toBe(1);
  });
  it('allows deliberate keyboard selection with Space',async()=>{
    const {doc,button,panel,key}=warning();
    const done=confirmSoftware(doc);
    key('Tab');
    expect(doc.activeElement).toBe(button);
    expect(key('Space')).toBe(true);
    await done;
    expect(panel.hidden).toBe(true);
  });
  it('allows the pointer action without a keyboard detour',async()=>{
    const {doc,button,panel,progress}=warning();
    const done=confirmSoftware(doc);
    button.dispatchEvent(new Event('click'));
    await done;
    expect(panel.hidden).toBe(true);
    expect(progress.hidden).toBe(false);
  });
});

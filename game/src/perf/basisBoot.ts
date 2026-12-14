/**
 * The renderer creates one lazy decoder for all four actor arrays. The
 * published KTX2 loader keeps its init promise even when that promise
 * rejects. Recalling init() on that same instance does not retry.
 *
 * No transfer, texture parse, shader work or renderer access belongs in
 * this loop. It only obtains the JS wrapper and WASM binary. Once a caller
 * hands Three a buffer it can become detached, so NEVER re-enter the loop
 * from a parse callback or retry the same compressed texture buffer.
 */
export interface BasisClient {
  readonly manager:{abort():unknown};
  readonly transcoderBinary:ArrayBuffer|null;
  init():Promise<void>;
  dispose():void;
}

export const decoderFailure='The texture decoder could not load after three attempts. Check your connection and reload the game.';
const backoff=[250,500] as const;
const deadline=30_000;
const wait=(ms:number)=>new Promise<void>(done=>{
  setTimeout(done,ms); // kiln-allow: network-only retry before title, never a game clock
});

function wasmHeader(binary:ArrayBuffer|null):boolean {
  // A connection can deliver an HTML error page with a 200 status. A
  // header check avoids sending it to a worker as if it were a module.
  // This is not a signature check and does not replace WASM validation.
  if(!binary||binary.byteLength<8)return false;
  const header=new DataView(binary,0,8);
  return header.getUint32(0,true)===0x6d736100&&header.getUint32(4,true)===1;
}

type Begin=(client:BasisClient)=>{promise:Promise<void>;local:boolean};
export function basisBoot<T extends BasisClient>(make:()=>T,pause=wait,begin?:Begin) {
  let active:T|undefined;
  let loading:Promise<T>|undefined;
  let disposed=false;
  let ready=false;
  function release(failed:boolean):void {
    const loader=active;
    active=undefined;
    if(!loader)return;
    // A failed JS request can leave its sibling WASM request running (or
    // vice versa). Every attempt uses a private LoadingManager, so this
    // cannot cancel a viewmodel or global asset request.
    if(failed)loader.manager.abort();
    loader.dispose();
  }
  async function open():Promise<T> {
    for(let attempt=0;attempt<=backoff.length;attempt++) {
      if(attempt)await pause(backoff[attempt-1]);
      if(disposed)throw Error('Texture decoder closed before initialization');
      // Unsupported renderer/configuration faults occur in the factory,
      // outside the retry block: never label those a connection failure.
      const loader=active=make();
      let expired=false;
      let timer:ReturnType<typeof setTimeout>|undefined;
      try {
        const start=begin?begin(loader):{promise:loader.init(),local:false};
        if(!start.local)timer=setTimeout(()=>{ // kiln-allow: abort a stalled boot fetch, not a simulation timer
          expired=true;
          if(active===loader)loader.manager.abort();
        },deadline);
        await start.promise;
        if(!expired&&!disposed&&wasmHeader(loader.transcoderBinary)){
          ready=true;
          return loader;
        }
      } catch {
        // FileLoader may include the full URL in this exception. Avoid
        // copying it into player UI or analytics. All waiters receive
        // the same short, actionable final error below.
      } finally {if(timer!==undefined)clearTimeout(timer);}
      release(!expired);
      if(disposed)throw Error('Texture decoder closed during initialization');
    }
    throw Error(decoderFailure);
  }
  return {
    acquire():Promise<T> {
      if(disposed)return Promise.reject(Error('Texture decoder is closed'));
      // The paired channel tasks must join *one* retry budget. Keep the
      // terminal rejection too; a late caller cannot create attempt four.
      return loading??=open();
    },
    dispose():void {
      if(disposed)return;
      disposed=true;
      release(!ready);
    },
  };
}

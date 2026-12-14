import {restorePayload} from './payload';

export type Packet={id:number;data:Uint8Array<ArrayBuffer>};
export type Answer=Packet|{id:number;error:string};
const scope=self as unknown as {postMessage:(answer:Answer,transfer?:Transferable[])=>void;
  onmessage:(event:MessageEvent<Packet>)=>void};
scope.onmessage=async({data:{id,data}})=>{
  try {
    const restored=await restorePayload(data);
    scope.postMessage({id,data:restored},[restored.buffer]);
  } catch(e) {
    scope.postMessage({id,error:e instanceof Error?e.message:'Unable to unpack payload'});
  }
};

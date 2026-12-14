// Tests need a byte reader, not the entire Node ambient type environment.
declare module 'node:fs' {
  export function readFileSync(file:string):Uint8Array;
  export function readFileSync(file:string,encoding:'utf8'):string;
}

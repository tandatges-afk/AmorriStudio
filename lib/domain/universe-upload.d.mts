import type {Asset} from './universe.mjs';
export const MAX_UNIVERSE_BYTES:number;
export class UploadError extends Error {status:number;constructor(status:number,message:string)}
export function stageUniverseUpload(body:ReadableStream<Uint8Array>|null,len:number,mime:string):Promise<{path:string;size:number;kind:Asset['kind'];sha256:string;cleanup:()=>Promise<void>}>;

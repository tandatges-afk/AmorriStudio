import type {FinalInput} from './premiere-final-policy.mjs';
import type {M5VerifiedMedia} from './premiere-review-m5.mjs';
export function syncFinal(input:FinalInput,progress?:(step:string)=>void):Promise<M5VerifiedMedia>;
export function validateMeta(meta:unknown,id:string):unknown;

export function assertSourceParent(input:FinalInput,meta:unknown,parent:unknown,root:string|undefined):boolean;

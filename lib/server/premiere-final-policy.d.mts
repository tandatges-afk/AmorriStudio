import type {M5Request,M5Scope,M5VerifiedMedia} from './premiere-review-m5.mjs';
export type FinalInput=M5Request&{expectedSha256:string;expectedFrames:number;sourceMediaId?:string;jobId?:string};
export function allFinalBookings(env?:Record<string,string|undefined>):boolean;
export function finalScopeAllowed(scope:unknown,env?:Record<string,string|undefined>):boolean;
export function finalInput(body:unknown):FinalInput;
export function finalEnabled(scope:unknown,env?:Record<string,string|undefined>):boolean;
export function sameRate(a:unknown,b:unknown):boolean;
export function assertFinalProof<T extends Partial<M5VerifiedMedia>>(input:FinalInput,p:T):T;

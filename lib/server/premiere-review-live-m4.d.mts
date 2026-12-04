/** Public type surface of M4 JS boundary. Runtime policy lives in the .mjs. */
export type M4Scope = {eventId:string;productId:string;mediaId:string;videoVersionId:string};
export type M4Database = {ref(path:string):unknown};
export function validM4Scope(scope:unknown):boolean;
export function m4VersionPath(scope:M4Scope):string;
export function m4LiveFlag(env?:Record<string,string|undefined>):boolean;
export function m4AdminList(options:{
  scope:Record<string,string>;
  authorizeAdmin:()=>boolean|Promise<boolean>;
  assertProduct:(scope:M4Scope)=>boolean|Promise<boolean>;
  database:M4Database;
}):Promise<unknown>;
export function m4GuestList(options:{
  scope:M4Scope;
  authorizeGuest:(scope:M4Scope)=>boolean|Promise<boolean>;
  database:M4Database;
}):Promise<unknown>;
export function m4GuestPost(options:{
  scope:M4Scope;
  body:unknown;
  authorizeGuest:(scope:M4Scope)=>boolean|Promise<boolean>;
  throttle:(scope:M4Scope)=>boolean|Promise<boolean>;
  database:M4Database;
  now?:()=>number;
}):Promise<unknown>;

export const resolvePilotScope:Readonly<M4Scope>;
export function resolvePilotEnabled(scope:unknown,env?:Record<string,string|undefined>):boolean;
export function m5ResolvePilot(options:{scope:Record<string,string>;body:unknown;authorizeAdmin:()=>boolean|Promise<boolean>;assertProduct:(scope:M4Scope)=>boolean|Promise<boolean>;database:M4Database;env?:Record<string,string|undefined>;now?:()=>number}):Promise<unknown>;

export const m5ResolveFinal:typeof m5ResolvePilot;

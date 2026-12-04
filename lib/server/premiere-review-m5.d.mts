/** M5 JS interface for TypeScript routes. Validation remains in the .mjs runtime. */
export type M5Scope={eventId:string;productId:string;mediaId:string;videoVersionId:string};
export type M5MediaScope={eventId:string;productId:string;mediaId:string};
export type M5Fps={numerator:number;denominator:number};
export type M5Request={scope:M5Scope;sequenceId:string;sequenceFps:M5Fps;sequenceStartFrame:number};
export type M5Database={ref(path:string):unknown};
export type M5VerifiedMedia={
  mediaSha256:string;mediaBytes:number;verifiedAt:number;
  previewFps:M5Fps;totalFrames:number;storageObjectKey:string;
};
export function m5Scope(scope:unknown):boolean;
export function m5MediaPath(scope:M5MediaScope):string;
export function m5VersionPath(scope:M5Scope):string;
export function m5LiveEnabled(env?:Record<string,string|undefined>):boolean;
export function m5AttachEnabled(scope:M5Scope,env?:Record<string,string|undefined>):boolean;
export function m5Request(body:unknown):M5Request;
export function m5TrustedVersion(record:unknown,scope:M5Scope):unknown;
export function m5ValidateProbe(report:unknown,expected:number):{fps:M5Fps;totalFrames:number};
export function m5VerifyS3(options:{
  headUrl:string;getUrl:string;
  fetchImpl?:typeof fetch;
  inspect?:(file:string)=>Promise<unknown>;
  tempRoot?:string;minFreeBytes?:number;now?:()=>number;
}):Promise<Omit<M5VerifiedMedia,'storageObjectKey'>>;
export function m5PublishExisting(options:{
  body:unknown;
  authorizeAdmin:()=>boolean|Promise<boolean>;
  assertMediaOwned:(scope:M5Scope)=>boolean|Promise<boolean>;
  getVerifiedMedia:(scope:M5Scope)=>M5VerifiedMedia|Promise<M5VerifiedMedia>;
  database:M5Database;
  versionSource?:{mediaId:string;legacyOriginal:boolean};
  now?:()=>number;
}):Promise<unknown>;
export function m5GuestVersions(options:{
  scope:M5MediaScope;
  authorizeGuest:()=>boolean|Promise<boolean>;
  assertMediaOwned:(scope:M5MediaScope)=>boolean|Promise<boolean>;
  database:M5Database;
}):Promise<unknown>;
export function m5GuestPlayback(options:{
  scope:M5Scope;
  authorizeGuest:()=>boolean|Promise<boolean>;
  assertMediaOwned:(scope:M5Scope)=>boolean|Promise<boolean>;
  database:M5Database;
  signUrl:(key:string)=>string|Promise<string>;
}):Promise<unknown>;

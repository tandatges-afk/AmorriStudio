import {pgRead,pgCas} from './selfhost/pg-db';
import {emptyState,type UniverseState} from '../domain/universe.mjs';
import {authenticatedAdmin,publicAuthFailure} from './firebase-admin';
const PATH='studioPlanner_v1/universe/site';
export const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function requireUniverseAdmin(request:Request){try{const actor=await authenticatedAdmin(request);return actor||json({error:'Chỉ Admin được quản lý Universe'},403)}catch(e){const f=publicAuthFailure(e);return json({error:f.error},f.status)}}
export async function readUniverse(){if(process.env.AMORRI_DATABASE_BACKEND!=='postgres')throw Error('UNIVERSE_POSTGRES_REQUIRED');const result=await pgRead(PATH);const value=result.value as UniverseState|null;return {state:value?{...emptyState(),...value}:emptyState(),etag:result.etag}}
export async function writeUniverse(state:UniverseState,etag:string|undefined){if(typeof etag!=='string')throw Error('UNIVERSE_NO_ETAG');if(Buffer.byteLength(JSON.stringify(state))>6*1024*1024)throw Error('UNIVERSE_LIMIT');const r=await pgCas(PATH,state,etag);return r.ok===true&&!r.conflict}

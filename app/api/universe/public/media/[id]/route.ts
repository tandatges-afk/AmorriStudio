import {publicAsset} from '@/lib/domain/universe.mjs';import {json,readUniverse} from '@/lib/server/universe-store';import {serveUniverseAsset} from '@/lib/server/universe-storage';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{const {id}=await params;const a=publicAsset((await readUniverse()).state,id);return a?await serveUniverseAsset(request,a):json({error:'Không tìm thấy media.'},404)}catch{return json({error:'Media tạm thời không khả dụng.'},503)}}

import {statfs} from 'node:fs/promises';
import {json,requireUniverseAdmin,readUniverse} from '@/lib/server/universe-store';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request){
 const auth=await requireUniverseAdmin(request);if(auth instanceof Response)return auth;
 try{
  const [fs,{state}]=await Promise.all([statfs(process.cwd()),readUniverse()]);
  const used=new Set([...state.drafts,...state.published].flatMap(p=>p.media));
  for(const p of [...Object.values(state.profiles??{}),...Object.values(state.publishedProfiles??{})])if(p?.logoId)used.add(p.logoId);
  const assets=Object.values(state.assets),sum=(items:typeof assets)=>items.reduce((n,a)=>n+a.size,0);
  const unused=assets.filter(a=>!used.has(a.id));
  return json({totalBytes:fs.blocks*fs.bsize,availableBytes:fs.bavail*fs.bsize,freeBytes:fs.bfree*fs.bsize,mediaBytes:sum(assets),mediaCount:assets.length,unusedCount:unused.length,unusedBytes:sum(unused),videos:assets.filter(a=>a.kind==='video').length});
 }catch{return json({error:'Không đọc được thông tin lưu trữ.'},503)}
}

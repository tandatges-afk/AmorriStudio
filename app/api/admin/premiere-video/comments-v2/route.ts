/** M4: authenticated, read-only editor comments, no staging reads, no publication. */
import {requireAdmin,productById} from '@/lib/server/delivery-http';
import {findBooking} from '@/lib/server/event-storage';
import {adminDatabase} from '@/lib/server/firebase-admin';
// @ts-ignore Node MJS boundary tested separately.
import {m4AdminList,m4LiveFlag} from '@/lib/server/premiere-review-live-m4.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const h={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer'};
const response=(status:number,code:string)=>Response.json({ok:false,code},{status,headers:h});
export async function GET(request:Request){
 if(!m4LiveFlag())return response(503,'M4_DISABLED');
 // Check authentication BEFORE reading URL/query/metadata or PostgreSQL.
 try{await requireAdmin(request);}catch{return response(401,'M4_ADMIN_REQUIRED');}
 try{
  const u=new URL(request.url);
  if(u.searchParams.size!==4 || [...u.searchParams.keys()].some(k=>
    !['eventId','productId','mediaId','videoVersionId'].includes(k)||u.searchParams.getAll(k).length!==1))
    return response(400,'M4_BAD_SCOPE');
  const scope=Object.fromEntries(['eventId','productId','mediaId','videoVersionId'].map(k=>[k,u.searchParams.get(k)||'']));
  const payload=await m4AdminList({scope,authorizeAdmin:async()=>true,
    assertProduct:async s=>{
      const found=await findBooking(s.eventId);
      productById(found.value,s.productId);
      // Media/version are joined by version registry, never a client-selected object key.
      return true;
    },database:adminDatabase()});
  return Response.json(payload,{headers:h});
 }catch(e){
  const code=String((e as Error)?.message||'');
  if(code==='M4_VERSION_NOT_PUBLISHED'||code==='M4_MEDIA_DENIED')return response(404,'M4_NOT_FOUND');
  if(code==='M4_BAD_SCOPE')return response(400,'M4_BAD_SCOPE');
  return response(503,'M4_BACKEND_UNAVAILABLE');
 }
}

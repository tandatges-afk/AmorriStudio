import {requireAdmin,productById,payload} from '@/lib/server/delivery-http';
import {findBooking} from '@/lib/server/event-storage';
import {adminDatabase} from '@/lib/server/firebase-admin';
import {m5ResolvePilot,resolvePilotEnabled} from '@/lib/server/premiere-review-live-m4.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const deny=(status:number,code:string)=>Response.json({ok:false,code},{status,headers});
export async function PATCH(request:Request){
 try{await requireAdmin(request);}catch{return deny(401,'M4_ADMIN_REQUIRED');}
 const q=new URL(request.url).searchParams;
 const keys=['eventId','productId','mediaId','videoVersionId'];
 if(q.size!==4||keys.some(k=>q.getAll(k).length!==1))return deny(400,'M4_BAD_SCOPE');
 const scope=Object.fromEntries(keys.map(k=>[k,q.get(k)||'']));
 if(!resolvePilotEnabled(scope))return deny(403,'RESOLVE_SCOPE_DENIED');
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return deny(415,'M4_JSON_REQUIRED');
 let body:Record<string,unknown>;try{body=await payload(request,1024);}catch{return deny(400,'RESOLVE_BAD_BODY');}
 try{
  const result=await m5ResolvePilot({scope,body,authorizeAdmin:async()=>true,assertProduct:async s=>{const found=await findBooking(s.eventId);productById(found.value,s.productId);return true;},database:adminDatabase()});
  return Response.json(result,{headers});
 }catch(e){const code=String((e as Error)?.message||'');
  if(code==='RESOLVE_BAD_BODY')return deny(400,code);
  if(code==='RESOLVE_SCOPE_DENIED')return deny(403,code);
  if(['M4_VERSION_NOT_PUBLISHED','M4_MEDIA_DENIED','RESOLVE_NOT_FOUND'].includes(code))return deny(404,'RESOLVE_NOT_FOUND');
  return deny(503,'RESOLVE_UNAVAILABLE');}
}

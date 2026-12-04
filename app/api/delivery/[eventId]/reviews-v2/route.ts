/** M4: version-scoped guest comment read/write. Never accepts a staging version. */
import {deliveryEvent,productById,payload} from '@/lib/server/delivery-http';
import {deliveryToken,verifyDeliveryGrant} from '@/lib/server/delivery-access';
import {conditionalDeliveryMutation} from '@/lib/server/delivery-cas';
import {reviewThrottle,type ReviewWindow} from '@/lib/domain/delivery-guest-writes';
import {adminDatabase} from '@/lib/server/firebase-admin';
// @ts-ignore Node MJS boundary tested separately.
import {m4GuestList,m4GuestPost,m4LiveFlag} from '@/lib/server/premiere-review-live-m4.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const h={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer'};
const deny=(status:number,code:string)=>Response.json({ok:false,code},{status,headers:h});
function queryScope(request:Request,eventId:string){
 const q=new URL(request.url).searchParams;
 if(q.size!==3 || [...q.keys()].some(k=>!['productId','mediaId','videoVersionId'].includes(k)||q.getAll(k).length!==1))throw Error('M4_BAD_SCOPE');
 return {eventId,productId:q.get('productId')||'',mediaId:q.get('mediaId')||'',videoVersionId:q.get('videoVersionId')||''};
}
async function verifyGuest(request:Request,scope:{eventId:string;productId:string;mediaId:string},write:boolean){
 const {value}=await deliveryEvent(request,scope.eventId,write,scope.productId);
 productById(value,scope.productId);
 return true;
}
export async function GET(request:Request,{params}:{params:Promise<{eventId:string}>}){
 if(!m4LiveFlag())return deny(503,'M4_DISABLED');
 try{
  const {eventId}=await params;const scope=queryScope(request,eventId);
  const r=await m4GuestList({scope,authorizeGuest:()=>verifyGuest(request,scope,false),database:adminDatabase()});
  return Response.json(r,{headers:h});
 }catch(e){const code=String((e as Error)?.message||'');
  if(code==='M4_BAD_SCOPE')return deny(400,'M4_BAD_SCOPE');
  if(code==='M4_VERSION_NOT_PUBLISHED')return deny(404,'M4_NOT_FOUND');
  if(code==='M4_GUEST_DENIED')return deny(403,'M4_DENIED');
  return deny(403,'M4_ACCESS_OR_BACKEND_DENIED');}
}
export async function POST(request:Request,{params}:{params:Promise<{eventId:string}>}){
 if(!m4LiveFlag())return deny(503,'M4_DISABLED');
 try{
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return deny(415,'M4_JSON_REQUIRED');
  const {eventId}=await params;const scope=queryScope(request,eventId);
  const body=await payload(request,4096);
  const r=await m4GuestPost({scope,body,authorizeGuest:()=>verifyGuest(request,scope,true),database:adminDatabase(),
    throttle:async s=>{
      const token=deliveryToken(request);await verifyDeliveryGrant(s.eventId,token,true);
      const grantId=token.split('.')[0];
      await conditionalDeliveryMutation<ReviewWindow>(`amorriDeliveryReviewLimits_v2/${s.eventId}/${grantId}`,
        previous=>({kind:'write' as const,value:reviewThrottle(previous,Date.now())}));
      return true;
    }});
  return Response.json(r,{status:201,headers:h});
 }catch(e){const code=String((e as Error)?.message||'');
  if(code==='M4_BAD_SCOPE')return deny(400,'M4_BAD_SCOPE');
  if(code.startsWith('REVIEW_'))return deny(422,'M4_COMMENT_INVALID');
  if(code==='M4_VERSION_NOT_PUBLISHED')return deny(404,'M4_NOT_FOUND');
  if(code==='M4_THROTTLED'||code==='REVIEW_TOO_FAST'||code==='REVIEW_HOURLY_LIMIT')return deny(429,'M4_RATE_LIMIT');
  return deny(403,'M4_ACCESS_OR_BACKEND_DENIED');}
}

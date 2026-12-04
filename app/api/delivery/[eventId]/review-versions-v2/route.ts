import {deliveryEvent,productById} from '@/lib/server/delivery-http';
import {listDeliveryMedia} from '@/lib/server/delivery-media';
import {adminDatabase} from '@/lib/server/firebase-admin';
// @ts-ignore M5 Node MJS boundary
import {m5GuestVersions,m5LiveEnabled} from '@/lib/server/premiere-review-m5.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const h={'Cache-Control':'private, no-store, max-age=0'};
const deny=(status:number,code:string)=>Response.json({ok:false,code},{status,headers:h});
export async function GET(request:Request,{params}:{params:Promise<{eventId:string}>}){
 if(!m5LiveEnabled())return deny(503,'M5_DISABLED');
 try{
  const {eventId}=await params;
  const q=new URL(request.url).searchParams;
  if(q.size!==2||[...q.keys()].some(k=>!['productId','mediaId'].includes(k)||q.getAll(k).length!==1))return deny(400,'M5_BAD_QUERY');
  const scope={eventId,productId:q.get('productId')||'',mediaId:q.get('mediaId')||''};
  // Product+grant authorization precedes any DB lookup.
  const {value}=await deliveryEvent(request,eventId,false,scope.productId);
  const product=productById(value,scope.productId);
  const result=await m5GuestVersions({scope,authorizeGuest:async()=>true,
    assertMediaOwned:async s=>(await listDeliveryMedia(product)).some(f=>f.id===s.mediaId&&f.isVideo),database:adminDatabase()});
  return Response.json(result,{headers:h});
 }catch{return deny(403,'M5_ACCESS_DENIED');}
}

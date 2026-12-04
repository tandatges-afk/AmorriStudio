import {deliveryEvent,productById} from '@/lib/server/delivery-http';
import {listDeliveryMedia} from '@/lib/server/delivery-media';
import {adminDatabase} from '@/lib/server/firebase-admin';
// @ts-ignore existing MJS
import {createPresignedR2Url} from '@/lib/server/r2-private-video.mjs';
// @ts-ignore M5 Node MJS boundary
import {m5GuestPlayback,m5LiveEnabled} from '@/lib/server/premiere-review-m5.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const h={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
const deny=(status:number,code:string)=>Response.json({ok:false,code},{status,headers:h});
export async function GET(request:Request,{params}:{params:Promise<{eventId:string}>}){
 if(!m5LiveEnabled())return deny(503,'M5_DISABLED');
 try{
  const {eventId}=await params;
  const q=new URL(request.url).searchParams;
  if(q.size!==3||[...q.keys()].some(k=>!['productId','mediaId','videoVersionId'].includes(k)||q.getAll(k).length!==1))return deny(400,'M5_BAD_QUERY');
  const scope={eventId,productId:q.get('productId')||'',mediaId:q.get('mediaId')||'',videoVersionId:q.get('videoVersionId')||''};
  const {value}=await deliveryEvent(request,eventId,false,scope.productId);
  const product=productById(value,scope.productId);
  const result=await m5GuestPlayback({scope,authorizeGuest:async()=>true,
    assertMediaOwned:async s=>(await listDeliveryMedia(product)).some(f=>f.id===s.mediaId&&f.isVideo),
    database:adminDatabase(),signUrl:async key=>createPresignedR2Url('GET',key,process.env,new Date(),900)});
  return Response.json(result,{headers:h});
 }catch{return deny(403,'M5_ACCESS_DENIED');}
}

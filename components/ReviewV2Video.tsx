'use client';
/** M5 additive viewer: V1 legacy stays untouched until a published V2 version exists. */
import {useCallback,useEffect,useRef,useState,type ReactNode,type FormEvent} from 'react';
import {versionedDeliveryName} from '@/lib/domain/delivery-version-name.mjs';
type Rate={numerator:number;denominator:number};
type Version={videoVersionId:string;versionLabel?:string;totalFrames:number;previewFps:Rate;publishedAt:number};
type Comment={id:string;frameIndex:number;name:string;text:string;resolved:boolean;createdAt:number};
type Payload={comments:Comment[];videoVersionId:string};
const enc=encodeURIComponent;
const fmt=(seconds:number)=>{
 const s=Math.max(0,Math.floor(seconds));return `${Math.floor(s/3600)?String(Math.floor(s/3600)).padStart(2,'0')+':':''}${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
};
export function ReviewV2Video({eventId,productId,mediaId,token,title,legacy,onLatestVersion}:{eventId:string;productId:string;mediaId:string;token:string;title:string;legacy:(label?:string)=>ReactNode;onLatestVersion?:(key:string,label:string)=>void}){
 const [versions,setVersions]=useState<Version[]|null>(null);
 const [legacyOriginal,setLegacyOriginal]=useState(false);
 const [listFailed,setListFailed]=useState(false);
 const [selected,setSelected]=useState('');const [comments,setComments]=useState<Comment[]>([]);
 const [url,setUrl]=useState('');const [error,setError]=useState('');
 const [name,setName]=useState('');const [message,setMessage]=useState('');const [sending,setSending]=useState(false);
 const [frame,setFrame]=useState(0);
 const player=useRef<HTMLVideoElement>(null);
 const version=versions?.find(x=>x.videoVersionId===selected);
 const base=`/api/delivery/${enc(eventId)}`;
 const headers={'x-amorri-delivery-token':token};
 const req=useCallback(async(url:string,init:RequestInit={})=>{
   const r=await fetch(url,{...init,cache:'no-store',headers:{...headers,...init.headers}});
   const data=await r.json();if(!r.ok)throw Error(String(data.code||data.error||`HTTP_${r.status}`));return data;
 },[token]);
 useEffect(()=>{let mounted=true;setVersions(null);setListFailed(false);setLegacyOriginal(false);
  void req(`${base}/review-versions-v2?productId=${enc(productId)}&mediaId=${enc(mediaId)}`)
    .then((x:{versions:Version[];legacyOriginal?:boolean})=>{if(!mounted)return;const list=Array.isArray(x.versions)?x.versions:[];setVersions(list);setLegacyOriginal(x.legacyOriginal===true||list.length===0);setSelected(list[0]?.videoVersionId||'');onLatestVersion?.(JSON.stringify([eventId,productId,mediaId]),list[0]?.versionLabel||(list.length===0?'V1':''));})
    .catch(e=>{if(mounted){if(e instanceof Error&&e.message==='M5_DISABLED')setVersions([]);else setListFailed(true);}});
  return()=>{mounted=false;};
 },[base,eventId,productId,mediaId,req,onLatestVersion]);
 const activeScope=useRef('');
 const scoped=version?`productId=${enc(productId)}&mediaId=${enc(mediaId)}&videoVersionId=${enc(version.videoVersionId)}`:'';
 activeScope.current=scoped;
 const loadComments=useCallback(async()=>{
  if(!scoped)return;
  try{const data=await req(`${base}/reviews-v2?${scoped}`) as Payload;if(activeScope.current===scoped)setComments(data.comments||[]);}
  catch(e){if(activeScope.current===scoped)setError(e instanceof Error?e.message:'Không đọc được góp ý');}
 },[req,base,scoped]);
 const loadPlayback=useCallback(async(keepAt=0)=>{
  if(!scoped)return;
  try{
   const v=await req(`${base}/review-playback-v2?${scoped}`) as {url:string};
   if(!v.url||!v.url.startsWith('https://'))throw Error('M5_BAD_PLAYBACK');
   if(activeScope.current===scoped){setUrl(v.url);if(keepAt>0)pendingTime.current=keepAt;}
  }catch(e){if(activeScope.current===scoped)setError(e instanceof Error?e.message:'Không phát được video');}
 },[req,base,scoped]);
 const pendingTime=useRef(0);const retry=useRef(0);
 useEffect(()=>{
  if(!version)return;
  retry.current=0;setUrl('');setComments([]);setError('');setFrame(0);
  void loadPlayback();void loadComments();
 },[selected,loadPlayback,loadComments,version?.videoVersionId]);
 const snapFrame=()=>{
  if(!version)return 0;
  const t=player.current?.currentTime||0;
  return Math.min(version.totalFrames-1,Math.max(0,Math.floor(t*version.previewFps.numerator/version.previewFps.denominator)));
 };
 const seek=(f:number)=>{if(!version||!player.current)return;
  player.current.currentTime=f*version.previewFps.denominator/version.previewFps.numerator;setFrame(f);
 };
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(!version)return;
  setSending(true);setError('');
  try{
   await req(`${base}/reviews-v2?${scoped}`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({videoVersionId:version.videoVersionId,frameIndex:frame,name:name.trim(),text:message.trim()})});
   setMessage('');await loadComments();
  }catch(e){setError(e instanceof Error?e.message:'Không gửi được bình luận');}
  finally{setSending(false);}
 };
 if(listFailed)return <div role="alert" className="delivery-player-loading">Chưa kiểm tra được phiên bản video. Vui lòng tải lại trang.</div>;
 if(versions===null)return <div className="delivery-player-loading">Đang kiểm tra phiên bản video…</div>;
 if(versions.length===0)return <>{legacy(legacyOriginal?"V1":undefined)}</>;
 const versionOptions=<select value={selected} onChange={e=>setSelected(e.target.value)}>{versions.map(v=><option key={v.videoVersionId} value={v.videoVersionId}>{v.versionLabel||v.videoVersionId.replace(/^VER_/,'')}</option>)}{legacyOriginal&&<option value="__ORIGINAL__">V1 (bản gốc)</option>}</select>;
 if(legacyOriginal&&selected==='__ORIGINAL__')return <section><label>Phiên bản review {versionOptions}</label>{legacy("V1")}</section>;
 return <section className="delivery-video" aria-label="Duyệt video theo phiên bản">
  <div className="delivery-video-main">
   <h4>{versionedDeliveryName(title,version?.versionLabel)}</h4>
   <label>Phiên bản review{' '}
    {versionOptions}
   </label>
   {url?<video key={selected} ref={player} src={url} controls playsInline preload="metadata"
     onTimeUpdate={()=>setFrame(snapFrame())}
     onLoadedMetadata={e=>{if(pendingTime.current>0&&pendingTime.current<e.currentTarget.duration){e.currentTarget.currentTime=pendingTime.current;}pendingTime.current=0;}}
     onError={()=>{if(retry.current===0){retry.current=1;void loadPlayback(player.current?.currentTime||0);}else{setError('Không phát được preview. Kiểm tra đồng bộ RustFS.');}}}/>
     :<p className="delivery-muted">Đang chuẩn bị video 1080p…</p>}
   {version&&<p className="delivery-muted">Mốc review: ~{fmt(frame*version.previewFps.denominator/version.previewFps.numerator)} · Frame {frame+1}/{version.totalFrames}. Không tự động đồng nhất với frame Premiere nếu chưa xác minh căn chỉnh.</p>}
  </div>
  <aside className="delivery-review">
   <h4>Góp ý theo phiên bản</h4>
   <div className="delivery-comments">
    {comments.map(c=><div className="delivery-comment" key={c.id}>
     <button type="button" onClick={()=>seek(c.frameIndex)}>▶ {version?fmt(c.frameIndex*version.previewFps.denominator/version.previewFps.numerator):'00:00'}</button>
     <strong>{c.name}</strong><span>{c.resolved?'✓ Đã xử lý':'Cần xử lý'}</span><p>{c.text}</p>
    </div>)}
    {!comments.length&&<p className="delivery-muted">Chưa có góp ý ở phiên bản này.</p>}
   </div>
   <form onSubmit={submit} className="delivery-form">
    <label>Tên người góp ý<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Nội dung<textarea required maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Dừng video đúng vị trí muốn góp ý…"/></label>
    <button type="submit" disabled={sending}>{sending?'Đang gửi…':'Gửi góp ý tại mốc này'}</button>
   </form>
   {error&&<div role="alert" className="delivery-alert">{error}</div>}
  </aside>
 </section>;
}

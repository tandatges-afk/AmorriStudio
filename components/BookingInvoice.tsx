'use client';
import {useState,useEffect,useRef} from 'react';
import {Copy,Download,X} from 'lucide-react';
import type {StudioEvent} from '@/lib/domain/types';
import {bookingInvoiceRows,bookingInvoiceText,type InvoiceRow} from '@/lib/domain/booking-invoice.mjs';

// Draw a shareable image locally, without uploading any customer data.
function invoicePng(rows:InvoiceRow[]):Promise<Blob>{
 const c=document.createElement('canvas');const ctx=c.getContext('2d');
 if(!ctx)return Promise.reject(new Error('Không thể tạo ảnh. Hãy sao chép nội dung.'));
 const width=1000,pad=64,max=width-2*pad;
 const wrap=(value:string)=>{
  const lines:string[]=[];let line='';
  for(const ch of Array.from(value)){if(line&&ctx.measureText(line+ch).width>max){lines.push(line);line=ch;}else line+=ch;}
  if(line)lines.push(line);return lines;
 };
 const blocks=rows.map(([label,value])=>{ctx.font='600 32px Arial';return {label,lines:wrap(value)};});
 c.width=width;c.height=220+blocks.reduce((n,b)=>n+72+b.lines.length*44,0)+130;
 ctx.fillStyle='#fffdf9';ctx.fillRect(0,0,c.width,c.height);
 ctx.fillStyle='#352a40';ctx.fillRect(0,0,width,184);
 ctx.fillStyle='#f3d09e';ctx.font='bold 28px Arial';ctx.fillText('AMORRI STUDIO',pad,62);
 ctx.fillStyle='#ffffff';ctx.font='bold 40px Arial';ctx.fillText('PHIẾU XÁC NHẬN THANH TOÁN',pad,129);
 let y=228;
 for(const b of blocks){ctx.fillStyle='#716778';ctx.font='24px Arial';ctx.fillText(b.label,pad,y);y+=42;ctx.fillStyle=b.label==='Còn lại'?'#24634e':'#352a40';ctx.font='600 32px Arial';for(const line of b.lines){ctx.fillText(line,pad,y);y+=44;}ctx.fillStyle='#e9e0e5';ctx.fillRect(pad,y-10,max,1);y+=30;}
 ctx.fillStyle='#716778';ctx.font='26px Arial';ctx.fillText('Vui lòng kiểm tra và xác nhận thông tin.',pad,y+25);
 return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('Không tạo được ảnh.')),'image/png'));
}
export function BookingInvoice({booking,onClose}:{booking:StudioEvent&{phone?:string};onClose:()=>void}){
 const [message,setMessage]=useState(''),[saving,setSaving]=useState(false);
 const closeRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{closeRef.current?.focus();},[]);
 let rows:InvoiceRow[]=[];let error='';try{rows=bookingInvoiceRows(booking);}catch(e){error=e instanceof Error?e.message:'Không đọc được số tiền';}
 const copy=async()=>{try{await navigator.clipboard.writeText(bookingInvoiceText(rows));setMessage('Đã sao chép. Có thể dán vào tin nhắn khách hàng.');}catch{setMessage('Không sao chép được. Hãy tải ảnh PNG.');}};
 const download=async()=>{setSaving(true);setMessage('');try{const blob=await invoicePng(rows),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`Amorri-hoa-don-${booking.id.replace(/[^A-Za-z0-9_-]/g,'_')}.png`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000);}catch(e){setMessage(e instanceof Error?e.message:'Không tạo được ảnh');}finally{setSaving(false);}};
 return <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-3" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section role="dialog" aria-modal="true" aria-label="Hóa đơn khách hàng" className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[#fffdf9] text-[#352a40] shadow-xl" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}}}>
   <header className="flex items-center justify-between gap-2 bg-[#352a40] px-5 py-4 text-white"><div><div className="text-xs font-bold tracking-widest text-[#f3d09e]">AMORRI STUDIO</div><div className="mt-1 text-lg font-bold">Hóa đơn · Xác nhận thanh toán</div></div><button type="button" ref={closeRef} onClick={onClose} aria-label="Đóng hóa đơn"><X size={20}/></button></header>
   <div className="overflow-y-auto p-5 space-y-3">{error?<p role="alert">{error}</p>:rows.map(([label,value])=><div key={label} className={`flex flex-wrap justify-between gap-2 border-b border-[#e9e0e5] pb-3 ${label==='Còn lại'?'rounded-lg bg-[#e4f2e9] p-3 text-[#24634e]':''}`}><span className="text-sm">{label}</span><strong className="min-w-0 break-all text-right">{value}</strong></div>)}<p className="text-xs">Vui lòng kiểm tra và xác nhận thông tin.</p>{message&&<p role="status" className="text-sm">{message}</p>}</div>
   <footer className="flex flex-wrap justify-end gap-2 border-t border-[#e9e0e5] p-4"><button type="button" className="secondary-button" onClick={()=>void copy()} disabled={!!error}><Copy size={16}/> Sao chép</button><button type="button" className="primary-button" onClick={()=>void download()} disabled={!!error||saving}><Download size={16}/> {saving?'Đang tạo…':'Tải ảnh PNG'}</button></footer>
  </section>
 </div>;
}

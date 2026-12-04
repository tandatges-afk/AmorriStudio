// Customer-facing information only. Never include staff costs, source links, or notes.
export const canCompleteBooking=status=>status==='pending'||status==='confirmed';
export function completionPayload(status,version){
 if(!canCompleteBooking(status)||typeof version!=='string'||!/^[a-f0-9]{64}$/.test(version))throw Error('Lịch không thể hoàn thành hoặc chưa có phiên bản mới nhất.');
 return {expectedVersion:version,completeAndSettle:true,changes:{status:'done'}};
}
// Server uses the current versioned booking; deposit is the existing cumulative paid field.
export function settlementChanges(booking,requested){
 if(!requested||typeof requested!=='object'||Array.isArray(requested)||Object.keys(requested).length!==1||requested.status!=='done')throw Error('Yêu cầu hoàn thành không hợp lệ.');
 if(!booking||!canCompleteBooking(booking.status))throw Error('Lịch không còn ở trạng thái có thể hoàn thành.');
 const {price,deposit}=booking;
 if(!Number.isSafeInteger(price)||!Number.isSafeInteger(deposit)||price<0||deposit<0)throw Error('Số tiền không hợp lệ. Vui lòng kiểm tra lịch.');
 return deposit<price?{status:'done',deposit:price}:{status:'done'};
}
const clean=(v)=>String(v??'').replace(/[\r\n\t]+/g,' ').trim()||'—';
const vnd=n=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0}).format(n)+' đ';
export function bookingInvoiceRows(b){
 const total=b.price,deposit=b.deposit;
 if(!Number.isSafeInteger(total)||!Number.isSafeInteger(deposit)||total<0||deposit<0)throw Error('Số tiền không hợp lệ. Vui lòng kiểm tra lịch.');
 const date=/^\d{4}-\d{2}-\d{2}$/.test(b.date)?b.date.split('-').reverse().join('/'):clean(b.date);
 return [['Khách hàng',clean(b.name)],...(typeof b.phone==='string'&&b.phone.trim()?[['Điện thoại',clean(b.phone)]]:[]),['Dịch vụ',clean(b.eventType)],['Ngày thực hiện',date],['Tổng hợp đồng',vnd(total)],[b.status==='done'?'Đã thanh toán':'Tiền cọc',vnd(deposit)],['Còn lại',vnd(Math.max(0,total-deposit))],...(deposit>total?[[b.status==='done'?'Thanh toán vượt hợp đồng':'Cọc vượt hợp đồng',vnd(deposit-total)]]:[])];
}
export function bookingInvoiceText(rows){return ['AMORRI STUDIO','PHIẾU XÁC NHẬN THANH TOÁN','',...rows.map(([label,value])=>`${label}: ${value}`),'','Vui lòng kiểm tra và xác nhận thông tin.'].join('\n');}

// Service confirmation: booking.price is the existing total, not a unit price plus extras.
const missing='—';
const str=v=>typeof v==='string'?clean(v):missing;
const moneyPlain=n=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0}).format(n);
const dateParts=(date)=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(date).map(x=>[x.type,x.value]));
function bookingDate(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return missing;
 const d=new Date(v+'T12:00:00Z');if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==v)return missing;
 return `${new Intl.DateTimeFormat('vi-VN',{weekday:'long',timeZone:'UTC'}).format(d)}, ${v.split('-').reverse().join('/')}`;
}
const clock=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?v:missing;
export function serviceConfirmation(b,now=new Date()){
 // Reuse financial validation; do not read internal costs or private delivery links.
 bookingInvoiceRows(b);
 const d=dateParts(now),stamp=d.year+d.month+d.day;
 const id=typeof b.id==='string'?b.id.replace(/[^A-Za-z0-9_-]/g,''):'';
 if(!id)throw Error('Thiếu mã lịch. Vui lòng tải lại thông tin.');
 const code=`HDDV-AMORRI-${stamp}-${id.slice(0,8).toUpperCase()}`;
 const two=b.isRuocDau===true;
 const phone=two?[['Nhà trai',str(b.phoneTrai)],['Nhà gái',str(b.phoneGai)]].map(([k,v])=>`${k}: ${v}`).join(' · '):str(b.phone);
 const time=two?`Nhà trai ${clock(b.startTrai)} · Nhà gái ${clock(b.startGai)} · Kết thúc ${clock(b.end)}`:`${clock(b.start)} – ${clock(b.end)}`;
 const place=two?`Nhà trai: ${str(b.locTrai)} · Nhà gái: ${str(b.locGai)}`:str(b.location);
 return {code,issued:`${d.day}/${d.month}/${d.year}`,customer:[['Họ tên',str(b.name)],['Điện thoại',phone],['Email',str(b.email)]],session:[['Ngày chụp',bookingDate(b.date)],['Giờ chụp',time],['Địa điểm',place]],service:str(b.eventType),total:b.price,deposit:b.deposit,paidLabel:b.status==='done'?'Đã thanh toán':'Đã cọc',excessLabel:b.status==='done'?'Thanh toán vượt hợp đồng':'Cọc vượt hợp đồng',balance:Math.max(0,b.price-b.deposit),excess:Math.max(0,b.deposit-b.price)};
}
export function serviceConfirmationText(p){return ['AMORRI STUDIO','PHIẾU XÁC NHẬN DỊCH VỤ',`Số phiếu: ${p.code}`,`Ngày lập: ${p.issued}`,'',...p.customer.map(([k,v])=>`${k}: ${v}`),...p.session.map(([k,v])=>`${k}: ${v}`),'',`Dịch vụ: ${p.service}`,`Tổng phiếu: ${vnd(p.total)}`,`${p.paidLabel}: ${vnd(p.deposit)}`,`Số tiền còn lại: ${vnd(p.balance)}`,...(p.excess?[`${p.excessLabel}: ${vnd(p.excess)}`]:[]),'','Vui lòng kiểm tra và xác nhận thông tin.'].join('\n');}
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const defaultMeasure=(text,size)=>Array.from(text).length*size*.65;
export function serviceConfirmationSvg(p,measure=defaultMeasure,logo=''){
 const W=1120,L=56,R=1064,muted='#69666c',ink='#242127',accent='#804781';
 const out=[];
 const text=(x,y,v,size=22,bold=false,color=ink,anchor='start')=>out.push(`<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${bold?700:400}" fill="${color}" text-anchor="${anchor}">${esc(v)}</text>`);
 const line=(x,y,x2,color='#ddd9df',w=1)=>out.push(`<path d="M${x} ${y}H${x2}" stroke="${color}" stroke-width="${w}"/>`);
 const rect=(x,y,w,h,fill,rx=0)=>out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`);
 const wrap=(s,max,size,bold=false)=>{const a=[];let part='';for(const word of String(s).split(/\s+/u)){const next=part?part+' '+word:word;if(measure(next,size,bold)<=max){part=next;continue;}if(part){a.push(part);part='';}for(const c of Array.from(word)){if(part&&measure(part+c,size,bold)>max){a.push(part);part='';}part+=c;}}if(part||!a.length)a.push(part);return a;};
 const hasLogo=/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(logo)&&logo.length<200000;
 if(hasLogo)out.push(`<image x="56" y="44" width="84" height="84" href="${logo}" xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="${logo}"/>`);
 text(hasLogo?154:L,83,'AMORRI STUDIO',32,true);text(hasLogo?154:L,116,'Photography & Film',19,false,muted);
 text(R,67,'PHIẾU XÁC NHẬN DỊCH VỤ',25,true,accent,'end');text(R,103,`Số phiếu  ${p.code}`,19,false,ink,'end');text(R,131,`Ngày lập  ${p.issued}`,19,false,muted,'end');line(L,157,R,ink,3);
 const column=(x,y,title,rows)=>{text(x,y,title,18,true,muted);line(x,y+14,x+474);y+=46;for(const [k,v] of rows){text(x,y,k,19,false,muted);const a=wrap(v,327,20,true);a.forEach((s,i)=>text(x+143,y+i*28,s,20,true));y+=Math.max(1,a.length)*28+9;}return y;};
 let y=Math.max(column(L,196,'KHÁCH HÀNG',p.customer),column(590,196,'BUỔI CHỤP',p.session))+10;
 line(L,y,R,ink,3);y+=32;
 text(L,y,'MÔ TẢ',18,true,muted);text(578,y,'SL',18,true,muted,'end');text(758,y,'ĐƠN GIÁ',18,true,muted,'end');text(875,y,'GIẢM',18,true,muted,'end');text(R,y,'THÀNH TIỀN',18,true,muted,'end');line(L,y+15,R);y+=46;
 const desc=wrap(p.service,460,22,true);desc.forEach((s,i)=>text(L,y+i*30,s,22,true));text(578,y,'1',21,false,ink,'end');text(758,y,moneyPlain(p.total),21,false,ink,'end');text(875,y,'—',21,false,muted,'end');text(R,y,moneyPlain(p.total),22,true,ink,'end');y+=desc.length*30+10;line(L,y,R);y+=20;
 const rows=[['Tổng phiếu',p.total],[p.paidLabel,p.deposit],...(p.excess?[[p.excessLabel,p.excess]]:[]),['Số tiền còn lại',p.balance]];
 rect(L,y,R-L,rows.length*55,'#faf9fa',12);
 rows.forEach(([k,v],i)=>{const top=y+i*55,last=i===rows.length-1;if(last)rect(L,top,R-L,55,'#f1e5f2',10);else if(i)line(L,top,R);text(L+18,top+35,k,last?23:21,last,last?accent:ink);text(R-18,top+35,vnd(v),last?25:22,true,last?accent:ink,'end');});y+=rows.length*55+42;
 text(L,y,'Vui lòng kiểm tra và xác nhận thông tin.',19,false,muted);text(R,y,'Phiếu xác nhận · Không phải hóa đơn thuế',17,false,muted,'end');
 const H=y+47;return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><rect width="${W}" height="${H}" fill="white"/>${out.join('')}</svg>`;
}

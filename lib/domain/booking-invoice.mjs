// Customer-facing information only. Never include staff costs, source links, or notes.
export const canCompleteBooking=status=>status==='pending'||status==='confirmed';
export function completionPayload(status,version){
 if(!canCompleteBooking(status)||typeof version!=='string'||!/^[a-f0-9]{64}$/.test(version))throw Error('Lịch không thể hoàn thành hoặc chưa có phiên bản mới nhất.');
 return {expectedVersion:version,changes:{status:'done'}};
}
const clean=(v)=>String(v??'').replace(/[\r\n\t]+/g,' ').trim()||'—';
const vnd=n=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0}).format(n)+' đ';
export function bookingInvoiceRows(b){
 const total=b.price,deposit=b.deposit;
 if(!Number.isSafeInteger(total)||!Number.isSafeInteger(deposit)||total<0||deposit<0)throw Error('Số tiền không hợp lệ. Vui lòng kiểm tra lịch.');
 const date=/^\d{4}-\d{2}-\d{2}$/.test(b.date)?b.date.split('-').reverse().join('/'):clean(b.date);
 return [['Khách hàng',clean(b.name)],...(typeof b.phone==='string'&&b.phone.trim()?[['Điện thoại',clean(b.phone)]]:[]),['Dịch vụ',clean(b.eventType)],['Ngày thực hiện',date],['Tổng hợp đồng',vnd(total)],['Tiền cọc',vnd(deposit)],['Còn lại',vnd(Math.max(0,total-deposit))],...(deposit>total?[['Cọc vượt hợp đồng',vnd(deposit-total)]]:[])];
}
export function bookingInvoiceText(rows){return ['AMORRI STUDIO','PHIẾU XÁC NHẬN THANH TOÁN','',...rows.map(([label,value])=>`${label}: ${value}`),'','Vui lòng kiểm tra và xác nhận thông tin.'].join('\n');}

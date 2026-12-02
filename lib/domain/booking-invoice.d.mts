export type InvoiceRow=[string,string];
export function canCompleteBooking(status:unknown):boolean;
export function completionPayload(status:unknown,version:unknown):{expectedVersion:string;changes:{status:'done'}};
export function bookingInvoiceRows(b:{name:string;phone?:string;eventType:string;date:string;price:number;deposit:number}):InvoiceRow[];
export function bookingInvoiceText(rows:InvoiceRow[]):string;

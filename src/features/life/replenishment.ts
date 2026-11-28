export interface PurchaseReceipt {
  id:string;
  quantity:number;
  date:string;
  price:string|null;
  currency:string|null;
  stocked:boolean;
}
export interface Replenishment {
  source:string;
  planned:number;
  unit:string;
  price:string|null;
  currency:string|null;
  note:string;
  cancelled:boolean;
  receipts:PurchaseReceipt[];
  reversals?:string[];
}
export const purchasedCount=(request:Replenishment)=>request.receipts.reduce((n,row)=>n+(request.reversals?.includes(row.id)?0:row.quantity),0);
export function validateReplenishment(request:Replenishment){
  const count=(n:number)=>Number.isSafeInteger(n)&&n>0&&n<=100000;
  const validMoney=(price:string|null,currency:string|null)=>price===null?currency===null:
    typeof price==="string"&&/^\d{1,14}(\.\d{1,4})?$/.test(price)&&typeof currency==="string"&&/^[A-Z]{3}$/.test(currency);
  if(!request||typeof request.source!=="string"||!request.source||!count(request.planned)
    ||typeof request.unit!=="string"||!request.unit.trim()||request.unit.length>20
    ||typeof request.note!=="string"||request.note.length>1000||typeof request.cancelled!=="boolean"
    ||!validMoney(request.price,request.currency)||!Array.isArray(request.receipts))throw Error("補貨需求格式無效");
  const seen=new Set<string>();
  for(const row of request.receipts){
    if(!row||typeof row.id!=="string"||!row.id||seen.has(row.id)||!count(row.quantity)
      ||typeof row.stocked!=="boolean"||!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||!validMoney(row.price,row.currency))throw Error("購入紀錄無效");
    seen.add(row.id);
  }
  if(request.reversals&&(!Array.isArray(request.reversals)||new Set(request.reversals).size!==request.reversals.length||request.reversals.some(id=>!seen.has(id))))throw Error("購入復原紀錄無效");
  if(purchasedCount(request)>request.planned)throw Error("購入數量超過預計數量");
}

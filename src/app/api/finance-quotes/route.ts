import { NextResponse } from "next/server";

type Quote = { symbol: string; name: string; price: string; date: string; market: "TWSE" | "TPEx" };
const sources = [
  {market:"TWSE",url:"https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL"},
  {market:"TPEx",url:"https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes"},
] as const;
function tradingDate(value: string) {
  const raw=value.replace(/[^0-9]/g,"");
  const iso=raw.length===7?String(Number(raw.slice(0,3))+1911)+"-"+raw.slice(3,5)+"-"+raw.slice(5):raw.length===8?raw.slice(0,4)+"-"+raw.slice(4,6)+"-"+raw.slice(6):"";
  const d=new Date(iso+"T00:00:00Z");
  return iso&&Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===iso?iso:"";
}
export async function GET(request: Request) {
  const q=(new URL(request.url).searchParams.get("q")??"").trim().slice(0,80).toLowerCase();
  if(!q)return NextResponse.json({quotes:[]});
  const results=await Promise.allSettled(sources.map(async ({market,url})=>{
    const res=await fetch(url,{next:{revalidate:3600},signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw Error("行情來源暫時無法使用");
    const raw: unknown=await res.json();
    if(!Array.isArray(raw))throw Error("行情格式異常");
    return raw.flatMap((r: Record<string,unknown>): Quote[]=>{
      const symbol=String(r.Code??r.SecuritiesCompanyCode??"").trim();
      const name=String(r.Name??r.CompanyName??r.SecuritiesCompanyName??"").trim();
      const price=String(r.ClosingPrice??r.Close??"").replace(/,/g,"").trim();
      const date=tradingDate(String(r.Date??""));
      if(!symbol||!name||!date||!/^\d{1,12}(\.\d{1,2})?$/.test(price)||Number(price)<=0)return [];
      return [{symbol,name,price,date,market}];
    });
  }));
  if(results.every(r=>r.status==="rejected"))return NextResponse.json({error:"官方行情暫時無法使用"},{status:503});
  const quotes=results.flatMap(r=>r.status==="fulfilled"?r.value:[])
    .filter(r=>r.symbol.toLowerCase().includes(q)||r.name.toLowerCase().includes(q))
    .sort((a,b)=>Number(b.symbol.toLowerCase()===q)-Number(a.symbol.toLowerCase()===q)).slice(0,20);
  return NextResponse.json({quotes},{headers:{"Cache-Control":"public, s-maxage=300, stale-while-revalidate=600"}});
}

import type { SupabaseClient } from '@supabase/supabase-js';
import {parseExchangeV3,type ExchangeV3Document} from './dictionaryExchange';
import type { ImportSession } from './importReview';
import {parseAI,type AIDocument} from './aiDictionary';
import {v3ErrorText} from './v3ErrorText';

export type ImportFormat='json'|'ai';
export const importMaxBytes=64*1024*1024;
export type ImportSourceResult=
 | {state:'empty'}
 | {state:'invalid';error:string}
 | {state:'valid';format:'json';count:number;document:ExchangeV3Document}
 | {state:'valid';format:'ai';count:number;document:AIDocument};

/** Local structural validation only; the server still validates versions, references and the final diff. */
export function inspectImportSource(raw:string,format:ImportFormat):ImportSourceResult{
 if(!raw.trim())return {state:'empty'};
 if(new Blob([raw]).size>importMaxBytes)return {state:'invalid',error:'檔案內容超過 64 MiB。'};
 try{
  if(format==='ai'){const document=parseAI(raw);return {state:'valid',format,count:document.entries.length,document};}
  const document=parseExchangeV3(raw);return {state:'valid',format,count:document.records.length,document};
 }catch(error){return {state:'invalid',error:error instanceof SyntaxError?'JSON 格式錯誤，請確認檔案內容完整。':v3ErrorText(error)};}
}

/** Until the atomic V3 confirmation flow is connected, fail closed.
 * Never send a V3 operation to the legacy review writer. */
export async function previewImportSource(
  _client: SupabaseClient,
  _owner: string,
  raw: string,
  format: "csv" | "json" | "md",
  _progress?: (done: number, total: number) => void,
): Promise<ImportSession> {
  if (format !== "json") throw Error("僅接受 V3 JSON 交換檔");
  parseExchangeV3(raw);
  throw Error("V3 變更確認與交易功能尚未啟用，未寫入任何資料");
}

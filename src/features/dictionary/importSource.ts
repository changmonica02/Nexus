import {parseExchangeV3,type ExchangeV3Document} from './dictionaryExchange';
import {v3ErrorText} from './v3ErrorText';

export const importMaxBytes=64*1024*1024;
export type ImportSourceResult=
 | {state:'empty'}
 | {state:'invalid';error:string}
 | {state:'valid';count:number;document:ExchangeV3Document};

/** Local structural validation only; the server still validates versions, references and the final diff. */
export function inspectImportSource(raw:string):ImportSourceResult{
 if(!raw.trim())return {state:'empty'};
 if(new Blob([raw]).size>importMaxBytes)return {state:'invalid',error:'檔案內容超過 64 MiB。'};
 try{
  const document=parseExchangeV3(raw);return {state:'valid',count:document.records.length,document};
 }catch(error){return {state:'invalid',error:error instanceof SyntaxError?'JSON 格式錯誤，請確認檔案內容完整。':v3ErrorText(error)};}
}


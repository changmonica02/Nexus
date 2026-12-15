// Initial cloud hydration, background refresh and durable outbox failures are separate.
type PullStatus={state:"loading"|"ready"|"error"|"offline";message?:string};
export type FinanceSyncStatus=PullStatus&{hydrated?:boolean;writeError?:string};
const states=new Map<string,FinanceSyncStatus>();
export const FINANCE_SYNC_EVENT="nexus-finance-sync-status";
export function financeSyncStatus(owner:string|null):FinanceSyncStatus|undefined {
 return owner?states.get(owner):undefined;
}
function publish(owner:string,next:FinanceSyncStatus){
 const old=states.get(owner);
 if(old&&old.state===next.state&&old.message===next.message&&old.hydrated===next.hydrated&&old.writeError===next.writeError)return;
 states.set(owner,next);
 if(typeof window!=="undefined")window.dispatchEvent(new Event(FINANCE_SYNC_EVENT));
}
export function setFinanceSyncStatus(owner:string,status:PullStatus){
 const old=states.get(owner);
 // A periodic pull must not invalidate an already usable snapshot, or hide a
 // real failure while retrying. Only a successful pull clears a pull failure.
 if(status.state==="loading"&&old&&(old.hydrated||old.state==="error"||old.state==="offline"))return;
 publish(owner,{...status,hydrated:status.state==="ready"||old?.hydrated===true,writeError:old?.writeError});
}
export function setFinanceWriteError(owner:string,message?:string){
 const old=states.get(owner);
 if(!old&&!message)return;
 publish(owner,{...(old??{state:"loading"}),writeError:message||undefined});
}
export function financeSyncNotice(localReady:boolean,localError:string,status:FinanceSyncStatus|undefined,hasRecords:boolean){
 if(localError)return {title:"無法讀取本機財務資料",message:localError};
 if(status?.writeError)return {title:"財務資料尚未同步至雲端",message:status.writeError};
 if(status?.state==="error")return {title:"財務雲端同步未完成",message:status.message||"同步失敗，已保留本機資料。"};
 if(status?.state==="offline"&&(!localReady||(!hasRecords&&!status.hydrated)))return {title:"目前離線，無法取得完整財務資料",message:"請恢復網路連線後重新同步。"};
 return undefined;
}

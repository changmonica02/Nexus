// In-memory only. A failed request never becomes a cached page.
const pages = new Map<string,{until:number;value:Promise<unknown>}>();
export function clearCatalogPages(){pages.clear();}
export function catalogPage<T>(key:string,load:()=>Promise<T>):Promise<T>{
  const cached=pages.get(key);
  if(cached && cached.until>Date.now())return cached.value as Promise<T>;
  const value=load();
  pages.delete(key);
  pages.set(key,{until:Date.now()+20000,value});
  if(pages.size>12)pages.delete(pages.keys().next().value!);
  void value.catch(()=>{if(pages.get(key)?.value===value)pages.delete(key);});
  return value;
}
if(typeof window!=='undefined' && window.addEventListener){
  window.addEventListener('nexus-dictionary-invalidated',clearCatalogPages);
  window.addEventListener('storage',e=>{if(e.key==='nexus-dictionary-invalidation')clearCatalogPages();});
  window.addEventListener('online',clearCatalogPages);
  window.addEventListener('focus',clearCatalogPages);
}

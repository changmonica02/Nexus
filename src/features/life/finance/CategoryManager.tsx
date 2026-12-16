import { useUnsavedDraft } from "../../dictionary/useUnsavedDraft";
import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "../workspaceSession";
import { OutlinedField } from "../../../components/OutlinedField";
import { ChevronDown, ChevronRight, MoreHorizontal, Plus, Palette } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { confirmDialog } from "../../../lib/confirmDialog";
import { FinancePanel, FinancePanelActions } from "./FinancePanels";
import { control, surface } from "../dashboard/styles";
import CategoryAppearanceFields from "../CategoryAppearanceFields";
import type { LifeRepository } from "../LifeRepository";
import { categoryColor, categoryReferences, categoryPath, recolorFinanceCategories, financeCategoryGradient } from "./categories";
import { financeRow, preferencesId, type FinanceCategory, type FinanceFolder, type FinancePayloads, type FinanceRecord } from "./model";

type CategoryType = FinanceCategory["type"];

function GradientFolder({color, open}: {color: string; open: boolean}) {
  const id = useId();
  return <svg width="24" height="24" viewBox="0 0 28 28" className="shrink-0" aria-hidden="true">
    <defs><linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop stopColor={color} style={{stopColor:`color-mix(in srgb, ${color} 62%, white)`}}/>
      <stop offset="60%" stopColor={color}/>
      <stop offset="100%" stopColor={color} style={{stopColor:`color-mix(in srgb, ${color} 76%, black)`}}/>
    </linearGradient></defs>
    <path d={open?"M2 7Q2 4 5 4H11L15 8H24Q26 8 26 11V12H5L2 23Z":"M2 7Q2 4 5 4H11L15 8H24Q26 8 26 11V23Q26 25 23 25H5Q2 25 2 22Z"} fill={`url(#${id})`}/>
    {open&&<path d="M6 11H26Q28 11 27 14L24 23Q23 25 21 25H3Z" fill={`url(#${id})`}/>}
  </svg>;
}

export default function CategoryManager({ categories, records, prefs, row, owner, repository }: {
  categories: FinanceCategory[]; records: FinanceRecord[]; prefs: FinancePayloads["preferences"];
  row?: FinanceRecord<"preferences">; owner: string | null; repository: LifeRepository;
}) {
  const [type, setType] = useState<CategoryType>("expense");
  const [draft, setDraft] = useState<FinanceCategory>();
  const [baseline, setBaseline] = useState<FinanceCategory>();
  const [transfer, setTransfer] = useState<FinanceCategory>();
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [problem, setProblem] = useState("");
  const folders=prefs.categoryFolders??[];
  const [expanded,setExpanded]=useState<string[]>([]);
  const [menu,setMenu]=useState<{id:string;folder:boolean}|undefined>();
  const [folderDraft,setFolderDraft]=useState<FinanceFolder>();
  const [moving,setMoving]=useState<{id:string;folder:boolean}>();
  const [moveLevel,setMoveLevel]=useState(0);
  const visible = categories.filter(category => category.type === type);
  const visibleFolders=folders.filter(f=>f.type===type);
  const toggle=(id:string)=>setExpanded(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  const folderPath=(f:FinanceFolder)=>[folders.find(p=>p.id===f.parent)?.name,f.name].filter(Boolean).join(" › ");

  const references = (id: string) => records.filter(record => categoryReferences(record).includes(id));
  const keyFor = (category: FinanceCategory) => workspaceKey(owner, "finance.category",
    row?.revision, categories.some(item => item.id === category.id) ? category.id : ["new", category.type]);
  const draftKey = baseline ? keyFor(baseline) : undefined;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(baseline);
  useUnsavedDraft(dirty, busy, undefined, draft && draftKey ? () => stashWorkspaceDraft(draftKey, draft) : undefined);
  const open = (category: FinanceCategory) => {
    setProblem("");
    setDraft(readWorkspaceDraft<FinanceCategory>(keyFor(category)) ?? category);
    setBaseline(category);
  };
  const save = async (next: FinanceCategory[], operation?: Parameters<LifeRepository["saveFinanceCategories"]>[2], nextFolders=folders) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setProblem("");
    try {
      const payload = { ...prefs, categories: next.filter(category => !category.archived).map(category => category.id), categorySettings: next, categoryFolders: nextFolders };
      await repository.saveFinanceCategories(row ? { ...row, payload } : financeRow(owner, "preferences", payload, preferencesId(owner)), row, operation);
      discardWorkspaceDraft(draftKey);
      setDraft(undefined);
      setTransfer(undefined);
      setFolderDraft(undefined);
      setMoving(undefined);
      setMenu(undefined);
      if(draft?.folder)setExpanded(old=>[...old,draft.folder!,...(folders.find(f=>f.id===draft.folder)?.parent?[folders.find(f=>f.id===draft.folder)!.parent!]:[])]);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "分類儲存失敗");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const dismiss = async () => {
    if (!busy && (JSON.stringify(baseline) === JSON.stringify(draft) || await confirmDialog({
      title: "捨棄修改", message: "要捨棄分類變更嗎？",
    }))) {
      discardWorkspaceDraft(draftKey);
      setDraft(undefined);
    }
  };
  const update = (category: FinanceCategory) => categories.map(item => item.id === category.id ? category : item);
  const newCategory=(folder?:string)=>open({id:crypto.randomUUID(),type,name:"",color:folders.find(f=>f.id===folder)?.color??categoryColor,archived:false,folder});
  const newFolder=(parent?:string)=>{setProblem("");setFolderDraft({id:crypto.randomUUID(),type,name:"",color:folders.find(f=>f.id===parent)?.color??categoryColor,parent});};
  const actionClass="min-h-11 w-full rounded-lg px-3 text-left hover:bg-zinc-500/10";
  const tree=(parent:string,depth:number):ReactNode=><ul className={depth?"ml-4 border-l border-[var(--color-border)] pl-2":"space-y-1"}>
    {visibleFolders.filter(f=>(f.parent??"")===parent).map(f=><li key={f.id}>
      <div className="flex items-center gap-2 py-1">
        <button type="button" className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left" onClick={()=>toggle(f.id)} aria-expanded={expanded.includes(f.id)}>
          {expanded.includes(f.id)?<ChevronDown size={16}/>:<ChevronRight size={16}/>}
          <GradientFolder color={f.color} open={expanded.includes(f.id)}/>
          <span className="break-all font-medium">{f.name}</span>
        </button>
        <button type="button" className="grid size-10 place-items-center" aria-label={f.name+" 更多操作"} onClick={()=>setMenu({id:f.id,folder:true})}><MoreHorizontal size={19}/></button>
      </div>
      {expanded.includes(f.id)&&tree(f.id,depth+1)}
    </li>)}
    {visible.filter(c=>(c.folder??"")===parent).map(c=><li key={c.id} className="flex items-center gap-2 py-1">
      <button type="button" className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left" onClick={()=>open(c)}><span className="size-3 shrink-0 rounded-full" style={{background:financeCategoryGradient(c.color)}}/><span className="break-all">{c.name}{c.archived&&"（已封存）"}</span></button>
      <button type="button" className="grid size-10 place-items-center" aria-label={c.name+" 更多操作"} onClick={()=>setMenu({id:c.id,folder:false})}><MoreHorizontal size={19}/></button>
    </li>)}
  </ul>;
  const selectedFolder=folders.find(f=>menu?.folder&&f.id===menu.id);
  const selectedCategory=categories.find(c=>menu&&!menu.folder&&c.id===menu.id);
  const moveFolder=folders.find(f=>moving?.folder&&f.id===moving.id);
  const moveCategory=categories.find(c=>moving&&!moving.folder&&c.id===moving.id);
  const possibleFolders=visibleFolders.filter(f=>f.id!==moving?.id && (!moveFolder||(!f.parent&&!folders.some(child=>child.parent===moveFolder.id)&&f.id!==moveFolder.parent)) && (moveLevel===1?!f.parent:moveLevel===2?!!f.parent:false));
  return <section className={surface+" space-y-3"} aria-label="分類管理">
    
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="分類類型">
      {(["expense","income"] as const).map(key=><button type="button" key={key} className={control+(type===key?" bg-zinc-500/15 font-semibold":"")} aria-pressed={type===key} disabled={busy} onClick={()=>setType(key)}>{key==="expense"?"支出分類":"收入分類"}</button>)}
      <div className="ml-auto flex items-center gap-2"><button type="button" className={control+" inline-flex items-center gap-2"} disabled={busy||(!visible.length&&!visibleFolders.length)} onClick={async()=>{if(await confirmDialog({title:"覆蓋分類顏色？",message:"將覆蓋所有"+(type==="expense"?"支出":"收入")+"分類及資料夾的顏色。原有自訂顏色將被取代，其他資料不受影響。"})){const next=recolorFinanceCategories(categories,folders,type);void save(next.categories,undefined,next.folders)}}}><Palette size={16}/>一鍵配色</button><button type="button" className="grid size-10 place-items-center" aria-label="新增" disabled={busy} onClick={()=>setMenu({id:"",folder:false})}><Plus size={22}/></button></div></div><div className="flex items-center justify-between"><span className="text-sm opacity-60">{visibleFolders.filter(f=>!f.parent).length+visible.filter(c=>!c.folder).length} 個主分類</span><button type="button" className="ml-auto text-sm" onClick={()=>setExpanded(visibleFolders.some(f=>expanded.includes(f.id))?[]:visibleFolders.map(f=>f.id))}>{visibleFolders.some(f=>expanded.includes(f.id))?"全部收合":"全部展開"}</button>
    </div>
    {!visible.length&&!visibleFolders.length&&<p>尚無分類。</p>}
    {tree("",0)}
    {menu&&<FinancePanel size="compact" aria-label="更多操作" dismissOnBackdrop onDismiss={()=>setMenu(undefined)}>
      <div className="space-y-1 p-3">
      {!menu.id&&<><button className={actionClass} onClick={()=>{setMenu(undefined);newCategory()}}>新增分類</button><button className={actionClass} onClick={()=>{setMenu(undefined);newFolder()}}>新增資料夾</button></>}
      {selectedFolder&&<>
        <button className={actionClass} onClick={()=>{setFolderDraft(selectedFolder);setMenu(undefined)}}>編輯資料夾</button>
        <button className={actionClass} onClick={()=>{setMenu(undefined);newCategory(selectedFolder.id)}}>新增分類</button>
        {!selectedFolder.parent&&<button className={actionClass} onClick={()=>{setMenu(undefined);newFolder(selectedFolder.id)}}>新增子資料夾</button>}
        <button className={actionClass} onClick={()=>{setMoving(menu);setTarget("");setMoveLevel(0);setMenu(undefined)}}>轉移</button>
        {[-1,1].map(direction=><button key={direction} className={actionClass} onClick={()=>{const peers=visibleFolders.filter(f=>(f.parent??"")===(selectedFolder.parent??"")),other=peers[peers.indexOf(selectedFolder)+direction];if(!other)return;const next=[...folders],a=next.indexOf(selectedFolder),b=next.indexOf(other);[next[a],next[b]]=[next[b],next[a]];void save(categories,undefined,next)}}>{direction<0?"向上移動":"向下移動"}</button>)}
        {!folders.some(f=>f.parent===selectedFolder.id)&&!categories.some(c=>c.folder===selectedFolder.id)&&<button className={actionClass+" text-red-600"} onClick={async()=>{if(await confirmDialog({title:"刪除資料夾",message:"確定刪除空資料夾？",danger:true}))void save(categories,undefined,folders.filter(f=>f.id!==selectedFolder.id))}}>刪除</button>}
      </>}
      {selectedCategory&&<>
        <button className={actionClass} onClick={()=>{setMenu(undefined);open(selectedCategory)}}>編輯分類</button>
        <button className={actionClass} onClick={()=>{setMoving(menu);setMoveLevel(0);setTarget("");setMenu(undefined)}}>轉移</button>
        <button className={actionClass} onClick={()=>{setTransfer(selectedCategory);setTarget("");setMenu(undefined)}}>併入其他分類</button>
        {[-1,1].map(direction=><button key={direction} className={actionClass} onClick={()=>{const peers=visible.filter(c=>(c.folder??"")===(selectedCategory.folder??"")),other=peers[peers.indexOf(selectedCategory)+direction];if(!other)return;const next=[...categories],a=next.indexOf(selectedCategory),b=next.indexOf(other);[next[a],next[b]]=[next[b],next[a]];void save(next)}}>{direction<0?"向上移動":"向下移動"}</button>)}
        <button className={actionClass} onClick={()=>void save(update({...selectedCategory,archived:!selectedCategory.archived}))}>{selectedCategory.archived?"恢復":"封存"}</button>
        {!references(selectedCategory.id).length&&<button className={actionClass+" text-red-600"} onClick={async()=>{if(await confirmDialog({title:"刪除分類",message:"確定刪除此分類？",danger:true}))void save(categories.filter(c=>c.id!==selectedCategory.id),{source:selectedCategory.id,affected:[]})}}>刪除</button>}
      </>}
      </div>
    </FinancePanel>}
    {folderDraft&&<FinancePanel size="small" aria-label="資料夾" dismissOnBackdrop busy={busy} onDismiss={()=>setFolderDraft(undefined)}>
      <form className="space-y-3 p-4" onSubmit={event=>{event.preventDefault();const item={...folderDraft,name:folderDraft.name.trim()};if(!item.name)return;void save(categories,undefined,folders.some(f=>f.id===item.id)?folders.map(f=>f.id===item.id?item:f):[...folders,item]);if(item.parent)setExpanded(old=>[...old,item.parent!])}}>
        <h4 className="font-semibold">資料夾</h4>
        <OutlinedField label="名稱"><input className={control} maxLength={160} required value={folderDraft.name} onChange={e=>setFolderDraft({...folderDraft,name:e.target.value})}/></OutlinedField>
        <CategoryAppearanceFields color={folderDraft.color} disabled={busy} onChange={patch=>setFolderDraft({...folderDraft,...patch})}/>
        {problem&&<p role="alert">{problem}</p>}
        <button className={control} disabled={busy}>儲存</button>
      </form>
    </FinancePanel>}
    {moving&&<FinancePanel size="small" aria-label="轉移" dismissOnBackdrop busy={busy} onDismiss={()=>setMoving(undefined)}>
      <div className="space-y-3 p-4"><h4 className="font-semibold">轉移「{moveFolder?.name??moveCategory?.name}」</h4>
        <div className="flex flex-wrap gap-2">{(moveFolder?[0,1]:[0,1,2]).map(level=><button type="button" key={level} className={control} aria-pressed={moveLevel===level} onClick={()=>{setMoveLevel(level);setTarget("")}}>{level===0?"根目錄":level===1?"第一層資料夾":"第二層資料夾"}</button>)}</div>
        {moveLevel!==0&&<select className={control+" w-full"} value={target} onChange={e=>setTarget(e.target.value)}><option value="">選擇資料夾</option>{possibleFolders.map(f=><option key={f.id} value={f.id}>{folderPath(f)}</option>)}</select>}
        {problem&&<p role="alert">{problem}</p>}
        <button className={control} disabled={busy||(moveLevel!==0&&!target)} onClick={()=>{const parent=moveLevel===0?undefined:target;if(moveFolder)void save(categories,undefined,folders.map(f=>f.id===moveFolder.id?{...f,parent}:f));else if(moveCategory)void save(update({...moveCategory,folder:parent}));if(parent)setExpanded(old=>[...old,parent,...(folders.find(f=>f.id===parent)?.parent?[folders.find(f=>f.id===parent)!.parent!]:[])])}}>確認轉移</button>
      </div>
    </FinancePanel>}
    {problem && !draft && !transfer && <p role="alert">{problem}</p>}
    {draft && <FinancePanel size="small" aria-label="編輯分類" dismissOnBackdrop busy={busy} onDismiss={() => void dismiss()}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => {
        event.preventDefault();
        const name = draft.name.trim();
        if (!name || categories.some(item => item.id !== draft.id && item.type === draft.type && (item.folder??"")===(draft.folder??"") && item.name === name)) {
          setProblem("請輸入同一位置未使用的分類名稱。");
          return;
        }
        const item = { ...draft, name };
        void save(categories.some(category => category.id === draft.id) ? update(item) : [...categories, item]);
      }}>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <h4 className="font-semibold">編輯分類</h4>
        <OutlinedField className="grid gap-1" label={"名稱"}><input className={control} required maxLength={160} value={draft.name} disabled={busy}
          onChange={event => setDraft({ ...draft, name: event.target.value })}/></OutlinedField>
        <CategoryAppearanceFields color={draft.color} disabled={busy} onChange={patch=>setDraft({ ...draft, ...patch })}/>
        {problem && <p role="alert">{problem}</p>}
        </div>
        <FinancePanelActions>
          <button className={control} disabled={busy}>儲存</button>
          <button type="button" className={control} disabled={busy} onClick={() => void dismiss()}>取消</button>
        </FinancePanelActions>
      </form>
    </FinancePanel>}
    {transfer && <FinancePanel size="small" aria-label="併入分類" dismissOnBackdrop busy={busy} onDismiss={() => setTransfer(undefined)}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
      <h4 className="font-semibold">併入「{transfer.name}」</h4>
      <p>將更新 {references(transfer.id).length} 筆交易、週期交易、預算或預估支出紀錄。</p>
      <OutlinedField className="grid gap-1" label={"目的分類"}><select className={control} value={target} disabled={busy} onChange={event => setTarget(event.target.value)}>
        <option value="">請選擇分類</option>
        {visible.filter(item => !item.archived && item.id !== transfer.id).map(item => <option key={item.id} value={item.id}>{categoryPath(item,folders)}</option>)}
      </select></OutlinedField>
      {problem && <p role="alert">{problem}</p>}
      </div>
      <FinancePanelActions>
        <button type="button" className={control} disabled={busy || !target}
          onClick={() => void save(categories.filter(item=>item.id!==transfer.id), { source: transfer.id, target, affected: references(transfer.id) })}>確認併入</button>
        <button type="button" className={control} disabled={busy} onClick={() => setTransfer(undefined)}>取消</button>
      </FinancePanelActions>
    </FinancePanel>}
  </section>;
}

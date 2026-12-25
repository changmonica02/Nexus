import { CalendarDays, Heart, Star, Sparkles, Cake, Gift, Flower2, Gem, Camera, Music, Sun, Moon, Coffee, Cat, Plane, House, GraduationCap, BookOpen, Trophy, Target, Flag, Clock, Briefcase, Bookmark, Ticket, Wallet, Rocket, Ban, ChevronDown, X, ImagePlus, RectangleHorizontal, List } from "lucide-react";
import { optimizeWorkspaceImage } from "../../lib/optimizeWorkspaceImage";
import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "./workspaceSession";
import { OutlinedField } from "../../components/OutlinedField";
import { useEffect, useRef, useState } from "react";
import ModalDialog from "../../components/ModalDialog";
import { confirmDialog } from "../../lib/confirmDialog";
import { useUnsavedDraft } from "../dictionary/useUnsavedDraft";
import { control, surface } from "./dashboard/styles";
import { civilDay, milestoneText } from "./milestoneDates";
import { newScheduleEvent, OccurrenceScope, saveScopedSchedule, scopedSchedule } from "./SchedulePanel";
import type { LifeRepository } from "./LifeRepository";
import { scheduleOccurrence, yearlyMilestoneRule } from "./scheduleRecurrence";
import type { ScheduleEvent, MilestoneCrop } from "./syncRecords";

type Milestone = NonNullable<ScheduleEvent["milestone"]>;
const defaultDetails: Milestone = { yearly: false, mode: "remaining", style: "green", image: null };
const markers = {
  calendar: { Icon: CalendarDays, label: "行事曆" },
  heart: { Icon: Heart, label: "愛心" },
  star: { Icon: Star, label: "星星" },
  sparkles: { Icon: Sparkles, label: "星芒" },
  cake: { Icon: Cake, label: "生日" },
  gift: { Icon: Gift, label: "禮物" },
  flower: { Icon: Flower2, label: "花朵" },
  gem: { Icon: Gem, label: "寶石" },
  camera: { Icon: Camera, label: "回憶" },
  music: { Icon: Music, label: "音樂" },
  sun: { Icon: Sun, label: "太陽" },
  moon: { Icon: Moon, label: "月亮" },
  coffee: { Icon: Coffee, label: "日常" },
  cat: { Icon: Cat, label: "寵物" },
  plane: { Icon: Plane, label: "旅行" },
  house: { Icon: House, label: "家庭" },
  graduation: { Icon: GraduationCap, label: "學業" },
  book: { Icon: BookOpen, label: "學習" },
  trophy: { Icon: Trophy, label: "成就" },
  target: { Icon: Target, label: "目標" },
  flag: { Icon: Flag, label: "里程碑" },
  clock: { Icon: Clock, label: "時間" },
  briefcase: { Icon: Briefcase, label: "工作" },
  bookmark: { Icon: Bookmark, label: "紀念" },
  ticket: { Icon: Ticket, label: "活動" },
  wallet: { Icon: Wallet, label: "財務" },
  rocket: { Icon: Rocket, label: "計畫" },
  none: { Icon: Ban, label: "無圖示" },
};
const markerKey = (marker: Milestone["marker"]): keyof typeof markers => !marker || marker === "dot" || !Object.prototype.hasOwnProperty.call(markers,marker) ? "calendar" : marker;

export function newMilestone(owner: string | null, anchor: Date): ScheduleEvent {
  return { ...newScheduleEvent(owner, anchor), starts_at: civilDay(anchor), ends_at: civilDay(anchor), all_day: true, milestone: defaultDetails };
}

const defaultCrop:MilestoneCrop={x:50,y:50,zoom:1};
export function MilestoneMarker({details,size=24}:{details:Milestone;size?:number}){
 const key=markerKey(details.marker), Marker=markers[key].Icon;
 return key==="none"?null:<Marker aria-hidden="true" size={size} strokeWidth={1.75} className="shrink-0"/>;
}
export function MilestoneAppearance({details,placement,children}:{details:Milestone;placement:"home"|"list";children:React.ReactNode}){
 const ref=useRef<HTMLDivElement>(null);
 const crop=(placement==="home"?details.homeCrop:details.listCrop)??details.crop??defaultCrop;
 const [light,setLight]=useState(false);
 useEffect(()=>{
  const el=ref.current;if(!el||!details.image)return;
  const img=new Image();let active=true;
  const sample=()=>{if(!active||!img.naturalWidth||!el.clientWidth||!el.clientHeight)return;
   const w=el.clientWidth,h=el.clientHeight,scale=Math.max(w/img.naturalWidth,h/img.naturalHeight)*crop.zoom;
   const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;
   const canvas=document.createElement("canvas");canvas.width=32;canvas.height=24;
   const ctx=canvas.getContext("2d");if(!ctx)return;
   try{ctx.scale(32/w,24/h);ctx.drawImage(img,(w-iw)*crop.x/100,(h-ih)*crop.y/100,iw,ih);
   const pixels=ctx.getImageData(0,0,22,24).data;let total=0;
   for(let i=0;i<pixels.length;i+=4)total+=(pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722);
   setLight(total/(pixels.length/4)>155);}catch{setLight(false);}
  };
  img.onload=sample;img.src=details.image;const observer=new ResizeObserver(sample);observer.observe(el);
  return()=>{active=false;observer.disconnect();img.onload=null;};
 },[details.image,crop.x,crop.y,crop.zoom]);
 const foreground=details.foreground??(details.image?(light?"#111111":"#ffffff"):undefined);
 const darkText=foreground?parseInt(foreground.slice(1,3),16)*.2126+parseInt(foreground.slice(3,5),16)*.7152+parseInt(foreground.slice(5,7),16)*.0722>155:false;
 return <div ref={ref} data-milestone-cover={!!details.image} data-milestone-custom={false} className={`milestone-appearance relative isolate h-full overflow-hidden rounded-xl`} style={details.image?{color:foreground}:undefined}>
 {details.image&&<><div aria-hidden="true" className="absolute inset-0 -z-20" style={{backgroundImage:`url("${details.image}")`,backgroundSize:"cover",backgroundPosition:`${crop.x}% ${crop.y}%`,transform:`scale(${crop.zoom})`,transformOrigin:`${crop.x}% ${crop.y}%`}}/><div aria-hidden="true" className="absolute inset-0 -z-10" style={{background:darkText?"linear-gradient(90deg,rgba(0,0,0,.72),rgba(0,0,0,.22))":"linear-gradient(90deg,rgba(255,255,255,.76),rgba(255,255,255,.22))"}}/></>}
 {children}</div>;
}
function CropGesture({crop,change,image,children}:{crop:MilestoneCrop;change:(crop:MilestoneCrop)=>void;image:string;children:React.ReactNode}){
 const points=useRef(new Map<number,{x:number;y:number}>());
 const current=useRef(crop);current.current=crop;
 const natural=useRef({w:0,h:0});
 useEffect(()=>{natural.current={w:0,h:0};const img=new Image();img.onload=()=>{natural.current={w:img.naturalWidth,h:img.naturalHeight};};img.src=image;return()=>{img.onload=null;};},[image]);
 const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
 const move=(dx:number,dy:number,factor:number,el:HTMLDivElement,cx:number,cy:number)=>{
  const old=current.current,w=el.clientWidth,h=el.clientHeight;
  const {w:iw,h:ih}=natural.current;if(!iw||!ih||!w||!h)return;
  const base=Math.max(w/iw,h/ih),zoom=clamp(old.zoom*factor,1,3),ratio=zoom/old.zoom;
  const axis=(size:number,original:number,percent:number,delta:number,center:number)=>{
   const before=original*base*old.zoom,after=original*base*zoom;
   const offset=(size-before)*percent/100,next=center-(center-offset)*ratio+delta;
   return after-size>.01?clamp(next/(size-after)*100,0,100):percent;
  };
  const next={x:axis(w,iw,old.x,dx,cx),y:axis(h,ih,old.y,dy,cy),zoom};
  current.current=next;change(next);
 };
 return <div role="group" aria-label="拖曳封面或雙指縮放" tabIndex={0} className="relative cursor-grab select-none active:cursor-grabbing" style={{touchAction:"none"}}
 onPointerDown={e=>{if(e.pointerType==="mouse"&&e.button!==0)return;if(points.current.size>=2)return;e.currentTarget.setPointerCapture(e.pointerId);points.current.set(e.pointerId,{x:e.clientX,y:e.clientY});}}
 onPointerMove={e=>{const map=points.current,prev=map.get(e.pointerId);if(!prev)return;const before=[...map.values()];map.set(e.pointerId,{x:e.clientX,y:e.clientY});const after=[...map.values()],rect=e.currentTarget.getBoundingClientRect();
 if(after.length===2){const distance=(a:typeof after)=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);const mid=(a:typeof after)=>({x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2});const a=mid(before),b=mid(after);move(b.x-a.x,b.y-a.y,distance(after)/Math.max(1,distance(before)),e.currentTarget,a.x-rect.left,a.y-rect.top);}
 else move(e.clientX-prev.x,e.clientY-prev.y,1,e.currentTarget,0,0);
 }}
 onPointerUp={e=>{points.current.delete(e.pointerId);}} onPointerCancel={e=>{points.current.delete(e.pointerId);}} onLostPointerCapture={e=>{points.current.delete(e.pointerId);}}
 onKeyDown={e=>{const d=10,keys:Record<string,[number,number,number]>={ArrowLeft:[-d,0,1],ArrowRight:[d,0,1],ArrowUp:[0,-d,1],ArrowDown:[0,d,1],"+":[0,0,1.1],"=":[0,0,1.1],"-":[0,0,1/1.1]};const k=keys[e.key];if(!k)return;e.preventDefault();move(...k,e.currentTarget,e.currentTarget.clientWidth/2,e.currentTarget.clientHeight/2);}}>
 {children}
 </div>;
}
export function MilestoneRow({event,anchor,open}:{event:ScheduleEvent;anchor:Date;open:()=>void}){
 const details=event.milestone??defaultDetails;
 return <MilestoneAppearance details={details} placement="list"><button type="button" className="flex min-h-16 w-full min-w-0 items-center gap-3 p-3 text-left" onClick={open}>
 <span ><MilestoneMarker details={details}/></span>
 <span className="min-w-0 break-words"><strong>{event.title}</strong><span className="block text-sm opacity-75">{milestoneText(event,anchor)}</span></span>
 </button></MilestoneAppearance>;
}
export function MilestoneHomeFace({details,title,value,open}:{details:Milestone;title:string;value:React.ReactNode;open?:()=>void}){const Tag=open?"button":"div";return <MilestoneAppearance details={details} placement="home"><Tag data-milestone-home-face className="h-full w-full min-w-0 p-3 text-left sm:p-4" onClick={open}><div className="flex items-center justify-between gap-1 text-sm opacity-80">重要日期<MilestoneMarker details={details} size={17}/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p><p className="break-words text-sm">{title}</p></Tag></MilestoneAppearance>;}
export function MilestoneHomeCard({event,days,open}:{event:ScheduleEvent;days:number;open:()=>void}){return <MilestoneHomeFace details={event.milestone??defaultDetails} title={event.title} value={<>{days} <span className="text-xs font-normal">天</span></>} open={open}/>;}
export function MilestoneForm({ initial, repository, close, occurrence }: {
  initial: ScheduleEvent; repository: LifeRepository; close: () => void; occurrence?: string;
}) {
  const [scope,setScope] = useState(occurrence ? "single" : "series");
  const series = { ...initial, repeat_rule: yearlyMilestoneRule(initial) };
  const item = occurrence ? scheduleOccurrence(series,occurrence) : undefined;
  const source = item ? scopedSchedule(series,item,scope) : series;
  return <MilestoneFields key={scope} initial={source} close={close} single={!!item&&scope==="single"}
    scopeOptions={item&&<OccurrenceScope value={scope} change={setScope}/>}
    persist={(event,remove)=>item?saveScopedSchedule(repository,series,item,scope,event,remove):repository.saveSchedule(event,remove)}/>;
}

function MilestoneFields({ initial, close, single, scopeOptions, persist }: {
  initial: ScheduleEvent; close: () => void; single: boolean; scopeOptions?: React.ReactNode;
  persist: (event: ScheduleEvent, remove: boolean) => Promise<void>;
}) {
  const draftKey = workspaceKey(initial.workspace_owner_id, "life.milestone", initial.revision ? initial.id : "new", initial.revision, initial.starts_at, single, initial.repeat_rule);
  const [temporary] = useState(() => readWorkspaceDraft<{ details: Milestone; repeat: ScheduleEvent["repeat_rule"]; name: string; date: string }>(draftKey));
  const [details, setDetails] = useState(temporary?.details ?? initial.milestone ?? defaultDetails);
  const [repeat, setRepeat] = useState(temporary ? temporary.repeat : initial.repeat_rule);
  const toggleYearly = (yearly: boolean) => {
    const milestone = { ...details, yearly };
    setDetails(milestone);
    setRepeat(yearly ? yearlyMilestoneRule({ ...initial, milestone }) : null);
  };
  const [name, setName] = useState(temporary?.name ?? initial.title);
  const initialDate = new Date(initial.starts_at).toISOString().slice(0, 10);
  const [date, setDate] = useState(temporary?.date ?? initialDate);
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [preview,setPreview]=useState<"home"|"list">("home");
  const [cropTarget,setCropTarget]=useState<"crop"|"homeCrop"|"listCrop">("crop");
  const crop=details[cropTarget]??details.crop??defaultCrop;
  const changeCrop=(value:MilestoneCrop)=>setDetails(current=>({...current,[cropTarget]:value}));
  const previewDetails=cropTarget==="crop"?{...details,homeCrop:undefined,listCrop:undefined}:details;
  const SelectedMarker = markers[markerKey(details.marker)].Icon;
  const [error, setError] = useState("");
  const dirty = name !== initial.title || date !== initialDate || JSON.stringify(details) !== JSON.stringify(initial.milestone) || JSON.stringify(repeat) !== JSON.stringify(initial.repeat_rule);
  useUnsavedDraft(dirty, busy, undefined, draftKey ? () => stashWorkspaceDraft(draftKey,{details,repeat,name,date}) : undefined);
  const dismiss = async () => {
    if (!busy && (!dirty || await confirmDialog({ title: "捨棄修改", message: "要離開重要日期編輯嗎？" }))) { discardWorkspaceDraft(draftKey); close(); }
  };
  const submit = async (remove = false) => {
    setBusy(true);
    setError("");
    try {
      const time = Date.parse(date + "T00:00:00Z");
      const milestone = { ...details, color: undefined, yearly: !single && details.yearly };
      const repeat_rule = milestone.yearly && repeat ? {
        ...repeat, frequency: "year" as const, interval: 1, until: "", count: null, anchorDay: date === initialDate ? repeat.anchorDay : Number(date.slice(8, 10)),
      } : null;
      await persist(remove ? initial : { ...initial, title: name.trim(), repeat_rule,
        starts_at: time, ends_at: time, milestone, updated_at: Date.now() }, remove);
      discardWorkspaceDraft(draftKey);
      close();
    } catch (error) {
      setError(error instanceof Error ? error.message : "重要日期儲存失敗");
    } finally { setBusy(false); }
  };
  return <ModalDialog dismissOnBackdrop aria-label="重要日期編輯" onDismiss={() => void dismiss()} busy={busy}
    className="m-auto max-h-[90dvh] w-[min(94vw,58rem)] overflow-hidden rounded-2xl border border-[var(--color-border)] shadow-2xl bg-[var(--color-bg)] text-[var(--color-text)] backdrop:bg-black/40">
    <header className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-3"><h2 className="text-xl font-semibold">{initial.revision ? "編輯重要日期" : "新增重要日期"}</h2><button type="button" aria-label="關閉" disabled={busy} onClick={()=>void dismiss()} className="grid size-10 place-items-center"><X size={20}/></button></header>
    <form className="flex max-h-[calc(90dvh-65px)] min-h-0 flex-col" onSubmit={event => { event.preventDefault(); if (!busy) void submit(); }}>
      <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-2 md:items-start"><div className="space-y-5">
      <section aria-label="基本資訊"><h3 className="mb-2 text-sm font-semibold"><span className="mr-2 text-[var(--color-primary)]">01</span>基本資訊</h3><div className="space-y-2 rounded-xl bg-[var(--color-sidebar-bg)] p-3">{scopeOptions}
      <OutlinedField className="grid gap-1" label={"名稱"}><input required className={control} maxLength={160} value={name} onChange={event => setName(event.target.value)}/></OutlinedField>
      <div className="divide-y divide-[var(--color-border)] px-1">
        <label className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2"><span>日期</span><input required className="min-w-0 max-w-full bg-transparent text-right text-sm" type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>
        {!single&&<label className="flex min-h-12 items-center justify-between gap-3 py-2"><span>每年重複</span><input type="checkbox" role="switch" className="relative h-6 w-11 shrink-0 appearance-none rounded-full bg-gray-400/40 transition-colors checked:bg-[var(--color-primary)] before:absolute before:left-0.5 before:top-0.5 before:size-5 before:rounded-full before:bg-white before:shadow-sm before:transition-transform checked:before:translate-x-5" checked={details.yearly} onChange={event=>toggleYearly(event.target.checked)}/></label>}

      </div></div></section>
      <section aria-label="顯示與外觀"><h3 className="mb-2 text-sm font-semibold"><span className="mr-2 text-[var(--color-primary)]">02</span>顯示與外觀</h3><div className="divide-y divide-[var(--color-border)] rounded-xl bg-[var(--color-sidebar-bg)] px-3">
        <label className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2"><span>天數顯示</span><select className="min-w-0 bg-transparent text-right text-sm" value={details.mode} onChange={event=>setDetails({...details,mode:event.target.value as Milestone["mode"]})}>
          <option value="remaining">倒數至下次日期</option><option value="elapsed">自上次日期累計</option>
        </select></label>
        <div className="relative flex min-h-12 items-center justify-between gap-2 py-2"><span>卡片圖示</span>
          <button type="button" aria-label="選擇卡片圖示" aria-expanded={pickerOpen} className="flex items-center gap-2 rounded-lg p-2 hover:bg-[var(--color-sidebar-bg)]" onClick={()=>setPickerOpen(!pickerOpen)}><SelectedMarker size={24} strokeWidth={1.75}/><ChevronDown size={16}/></button>
          {pickerOpen&&<><button type="button" tabIndex={-1} aria-label="關閉圖示選擇器" className="fixed inset-0 z-10 cursor-default" onClick={()=>setPickerOpen(false)}/><div className="absolute right-0 top-full z-20 grid w-[min(17rem,75vw)] grid-cols-6 gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-2 shadow-lg" onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();setPickerOpen(false);}}}>
          {(Object.keys(markers) as (keyof typeof markers)[]).map(marker=>{const {Icon,label}=markers[marker];return <button key={marker} type="button" title={label} aria-label={label} aria-pressed={markerKey(details.marker)===marker} className={`flex aspect-square items-center justify-center rounded-lg hover:bg-[var(--color-sidebar-bg)] ${markerKey(details.marker)===marker?"bg-[var(--color-sidebar-bg)] ring-1 ring-current":""}`} onClick={()=>{setDetails(current=>({...current,marker}));setPickerOpen(false);}}><Icon size={24} strokeWidth={1.75}/></button>;})}
          </div></>}
        </div>
      <label className="flex cursor-pointer flex-wrap items-center gap-2 py-3"><ImagePlus size={20}/><span className="text-sm">{details.image?"更換封面圖片":"新增封面圖片"}</span><span className="text-xs opacity-60">PNG、JPEG、WebP · 自動最佳化</span><input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp"
        disabled={busy} onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setError("");
          setBusy(true);
          try { const image = await optimizeWorkspaceImage(file); setDetails(current => ({ ...current, image })); }
          catch (error) { setError(error instanceof Error ? error.message : "圖片處理失敗"); }
          finally { setBusy(false); }
        }}/></label>
      <label className="flex min-h-12 items-center justify-between gap-2 py-2">文字與圖示顏色<select value={details.foreground?"custom":"auto"} onChange={e=>setDetails(current=>({...current,foreground:e.target.value==="custom"?"#ffffff":undefined}))}><option value="auto">自動</option><option value="custom">自訂</option></select>{details.foreground&&<input type="color" aria-label="自訂文字與圖示顏色" value={details.foreground} onChange={e=>setDetails(current=>({...current,foreground:e.target.value}))}/>}</label>
      {details.image && <button type="button" className={control} disabled={busy} onClick={() => setDetails(current=>({ ...current, image: null }))}>移除圖片</button>}
      </div></section></div>
      <section className="space-y-3 rounded-xl bg-[var(--color-sidebar-bg)] p-3 md:sticky md:top-0" aria-label="即時預覽">
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">即時預覽</h3><div className="flex gap-1">
          <button type="button" aria-label="首頁預覽" aria-pressed={preview==="home"} className={`${control} ${preview==="home"?"theme-primary":""}`} onClick={()=>{setPreview("home");if(cropTarget==="listCrop")setCropTarget("homeCrop");}}><RectangleHorizontal size={19}/></button>
          <button type="button" aria-label="清單預覽" aria-pressed={preview==="list"} className={`${control} ${preview==="list"?"theme-primary":""}`} onClick={()=>{setPreview("list");if(cropTarget==="homeCrop")setCropTarget("listCrop");}}><List size={19}/></button>
        </div></div>
        <div className="grid min-h-52 place-items-center rounded-lg bg-[var(--color-bg)] p-4"><div className={preview==="home"?"mx-auto w-full max-w-64":"w-full"}>
          {(()=>{const card=preview==="home"?<div className="nexus-home-shell"><div data-home-ticket data-home-ticket-single className="grid"><MilestoneHomeFace details={previewDetails} title={name||"重要日期"} value={milestoneText({...initial,milestone:details,starts_at:Date.parse(date+"T00:00:00Z")},new Date())}/></div></div>:<MilestoneAppearance details={previewDetails} placement="list"><div className="flex min-h-16 items-center gap-3 p-3"><MilestoneMarker details={details}/><div><strong>{name||"重要日期"}</strong><p>{milestoneText({...initial,milestone:details,starts_at:Date.parse(date+"T00:00:00Z")},new Date())}</p></div></div>}</MilestoneAppearance>;return details.image?<CropGesture key={cropTarget+preview} crop={crop} change={changeCrop} image={details.image}>{card}</CropGesture>:card;})()}
        </div></div>
        {details.image&&<details open className="space-y-2 rounded-xl border border-[var(--color-border)] p-3"><summary className="cursor-pointer font-medium">封面位置</summary>
          <label className="flex justify-between gap-2">調整範圍<select value={cropTarget} onChange={e=>{const target=e.target.value as typeof cropTarget;setCropTarget(target);if(target==="homeCrop")setPreview("home");if(target==="listCrop")setPreview("list");}}><option value="crop">共用設定</option><option value="homeCrop">首頁卡片</option><option value="listCrop">重要日期清單</option></select></label>
          <p className="text-xs opacity-70">直接拖曳預覽，雙指開合縮放。</p>
          <div className="flex flex-wrap gap-2"><button type="button" className={control} onClick={()=>changeCrop(defaultCrop)}>重設位置</button>{cropTarget!=="crop"&&<button type="button" className={control} onClick={()=>setDetails(current=>({...current,[cropTarget]:undefined}))}>沿用共用設定</button>}</div>
        </details>}
      </section></div>
      {error && <p role="alert">{error}</p>}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--color-border)] px-5 py-3">
        <button className="theme-primary order-3 min-h-11 rounded-xl px-4 py-2 font-medium disabled:opacity-50" disabled={busy}>儲存重要日期</button>
        <button type="button" className={`${control} order-2`} disabled={busy} onClick={() => void dismiss()}>取消</button>
        {!!initial.revision && <button type="button" className="order-1 mr-auto min-h-11 px-2 text-sm text-[var(--color-text)] opacity-75 hover:text-red-500 hover:opacity-100" disabled={busy} onClick={async () => {
          if (await confirmDialog({ title: "刪除重要日期", message: `確定刪除「${initial.title}」？`, danger: true })) await submit(true);
        }}>刪除重要日期</button>}
      </div>
    </form>
  </ModalDialog>;
}

export function MilestonesPanel({ events, anchor, open, create }: {
  events: ScheduleEvent[]; anchor: Date; open: (event: ScheduleEvent) => void; create: () => void;
}) {
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">重要日期</h2><button className={control} onClick={create}>新增重要日期</button>
    </div>
    {events.length ? <ul className="grid gap-3 sm:grid-cols-2">{events.map(event =>
      <li key={event.id}><MilestoneRow event={event} anchor={anchor} open={() => open(event)}/></li>)}</ul> : <p className={surface}>尚無重要日期。</p>}
  </section>;
}

"use client";
import {useEffect,useState,type CSSProperties} from "react";
import {themeRegistry,readThemeVariant,saveThemeVariant,type AppTheme} from "../lib/appTheme";

function ThemePreview({preset}:{preset:typeof themeRegistry[number]}){
  return <span aria-hidden="true" className="nexus-theme-preview" data-theme={preset.id} style={{...preset.tokens,aspectRatio:"3 / 2",containerType:"inline-size"} as CSSProperties}>
    <span style={{display:"grid",height:"100%",gridTemplateRows:"minmax(0,1fr) 24%",gap:"6cqw",padding:"8cqw",boxSizing:"border-box"}}>
      <span style={{display:"grid",gridTemplateColumns:"1.25fr 1fr",gap:"5cqw",minHeight:0}}>
        <span className="nexus-progress-card" style={{display:"flex",flexDirection:"column",justifyContent:"center",gap:"2cqw",padding:"6cqw",borderRadius:"min(var(--radius-card), 10cqw)"}}>
          <span style={{fontSize:"7cqw",whiteSpace:"nowrap"}}>進度</span>
          <span style={{fontSize:"15cqw",lineHeight:1,fontWeight:600,whiteSpace:"nowrap"}}>3/8</span>
          <span style={{display:"block",height:"2cqw",width:"100%",borderRadius:99,background:"var(--theme-progress-track)"}}><span style={{display:"block",width:"37.5%",height:"100%",borderRadius:99,background:"var(--theme-progress-accent)"}}/></span>
        </span>
        <span className="nexus-date-card" style={{display:"flex",flexDirection:"column",justifyContent:"center",alignItems:"center",gap:"2cqw",padding:"3cqw",borderRadius:"min(var(--radius-card), 10cqw)"}}>
          <span style={{fontSize:"7cqw",whiteSpace:"nowrap"}}>12月</span>
          <span style={{fontSize:"17cqw",lineHeight:1,fontWeight:600}}>24</span>
        </span>
      </span>
      <span className="preview-action theme-primary" style={{display:"flex",alignItems:"center",justifyContent:"center",padding:0,fontSize:"7cqw",whiteSpace:"nowrap",borderRadius:"min(var(--radius-control), 8cqw)"}}>開始學習</span>
    </span>
  </span>;
}

export default function ThemePicker({theme,onThemeChange}:{theme:AppTheme;onThemeChange:(theme:AppTheme)=>void}){
  const [systemVariant,setSystemVariant]=useState<AppTheme>("light");
  useEffect(()=>{
    if(theme!=="system")return;
    const media=window.matchMedia("(prefers-color-scheme: dark)");
    const update=()=>setSystemVariant(readThemeVariant(media.matches));
    update();media.addEventListener("change",update);
    return ()=>media.removeEventListener("change",update);
  },[theme]);
  const resolved=theme==="system"?systemVariant:theme;
  const current=resolved==="dark-colorful"?"midnight":resolved;
  return <div className="w-full space-y-3">{(["light","dark","style"] as const).map(group=><section key={group}>
    <p className="mb-2 text-xs opacity-75">{group==="style"?"風格主題":group==="dark"?"深色主題":"淺色主題"}</p>
    <div className="grid grid-cols-2 gap-2">{themeRegistry.filter(p=>p.group===group).map(preset=><button key={preset.id} type="button" aria-pressed={current===preset.id} className="min-w-0 rounded-lg border p-1 text-xs aria-pressed:ring-2 aria-pressed:ring-current focus-visible:outline-2 focus-visible:outline-offset-2" style={{borderColor:"var(--color-border)"}} onClick={()=>{saveThemeVariant(preset.id);onThemeChange(preset.id);}}>
      <ThemePreview preset={preset}/>
      <span className="mt-1 flex min-h-6 items-center justify-center gap-1">{preset.name}{current===preset.id&&<span aria-hidden="true">✓</span>}</span>
    </button>)}</div>
  </section>)}</div>;
}

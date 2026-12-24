"use client";
import {useEffect,useState,type CSSProperties} from "react";
import {themeRegistry,readThemeVariant,saveThemeVariant,type AppTheme} from "../lib/appTheme";

function ThemePreview({preset}:{preset:typeof themeRegistry[number]}){
  return <span aria-hidden="true" className="nexus-theme-preview" data-theme={preset.id} style={preset.tokens as CSSProperties}>
    <span className="workspace-topbar"><span>☰ Nexus</span><span>12月</span></span>
    <span className="preview-body">
      <span className="preview-week">{[21,22,23,24,25,26,27].map(day=><span key={day} className={day===24?"preview-day":undefined}>{day}</span>)}</span>
      <span className="preview-cards">
        <span className="nexus-progress-card"><span>今日進度</span><span className="preview-number">3/8</span><span className="block h-0.5 w-2/3 rounded-full" style={{background:"var(--theme-progress-accent)"}}/></span>
        <span className="nexus-date-card"><span>重要日期</span><span className="preview-number">29</span><span>天</span></span>
      </span>
      <span className="preview-task">□ 今日規劃</span>
      <span className="preview-task">□ 學習任務</span>
    </span>
    <span className="preview-footer"><span className="preview-action">▷ 開始學習</span></span>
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

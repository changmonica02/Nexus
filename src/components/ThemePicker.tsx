"use client";
import {useEffect,useState,useRef,type CSSProperties} from "react";
import {themeRegistry,readThemeVariant,saveThemeVariant,type AppTheme} from "../lib/appTheme";

import {HomeProgressCards} from "../features/life/PlanningView";
import {MilestoneHomeFace} from "../features/life/Milestones";

function ThemePreview({preset}:{preset:typeof themeRegistry[number]}){
  const ref=useRef<HTMLDivElement>(null);const [scale,setScale]=useState(.4);
  useEffect(()=>{const el=ref.current;if(!el)return;const update=()=>setScale(el.clientWidth/360);update();const observer=new ResizeObserver(update);observer.observe(el);return()=>observer.disconnect();},[]);
  return <div ref={ref} aria-hidden="true" className="nexus-theme-preview" data-theme={preset.id} style={{...preset.tokens,aspectRatio:"3 / 2",display:"block",position:"relative",overflow:"hidden"} as CSSProperties}>
    <div className="nexus-home-shell" style={{display:"block",position:"absolute",width:360,height:240,transform:`scale(${scale})`,transformOrigin:"top left",padding:12,boxSizing:"border-box"}}>
      <div className="nexus-home-content nexus-surface-content text-[var(--color-text)]"><div className="space-y-4 pb-3"><div data-home-ticket className="grid grid-cols-2 gap-3"><HomeProgressCards completed={3} total={8} today={new Date(2026,11,24)}/><MilestoneHomeFace details={{yearly:false,mode:"remaining",style:"green",image:null}} title="學測" value={<>28 <span className="text-xs font-normal">天</span></>}/></div></div>
      <div data-learning-home className="block"><div className="theme-primary flex items-center justify-center h-9 rounded-lg">開始學習</div></div></div>
    </div>
  </div>;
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
  const isLight = (preset:typeof themeRegistry[number]) => !preset.dark || preset.id==="orange-day";
  const ordered = [...themeRegistry.filter(isLight), ...themeRegistry.filter(preset=>!isLight(preset))];
  return <div className="grid w-full grid-cols-2 gap-x-2 gap-y-3">{ordered.map(preset=><button key={preset.id} type="button" aria-pressed={current===preset.id} className="group min-w-0 border-0 bg-transparent p-0 text-xs focus-visible:outline-2 focus-visible:outline-offset-2" onClick={()=>{saveThemeVariant(preset.id);onThemeChange(preset.id);}}>
      <div className="block rounded-lg group-aria-pressed:ring-1 group-aria-pressed:ring-current group-aria-pressed:ring-offset-1 group-aria-pressed:ring-offset-transparent"><ThemePreview preset={preset}/></div>
      <span className="mt-1 flex min-h-5 items-center justify-center gap-1">{preset.name}{current===preset.id&&<span aria-hidden="true">✓</span>}</span>
    </button>)}</div>;
}

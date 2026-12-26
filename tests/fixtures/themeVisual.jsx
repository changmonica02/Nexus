import React from 'react';
import {createRoot} from 'react-dom/client';
import ThemePicker from '../../src/components/ThemePicker';
import {applyAppTheme,themeRegistry} from '../../src/lib/appTheme';
import {HomeProgressCards} from '../../src/features/life/PlanningView';
import {MilestoneHomeFace} from '../../src/features/life/Milestones';
const today=new Date(2026,11,24);
function App(){
 return <><main data-visual-live className="nexus-home-shell"><div className="nexus-home-content"><div className="space-y-4 pb-3"><div data-home-ticket className="grid grid-cols-2 gap-3"><HomeProgressCards completed={3} total={8} today={today}/><MilestoneHomeFace details={{yearly:false,mode:'remaining',style:'green',image:null}} title="學測" value={<>28 <span className="text-xs font-normal">天</span></>}/></div></div><div data-learning-home><div className="theme-primary flex h-9 items-center justify-center rounded-lg">開始學習</div></div></div>
 <section className="nexus-surface-card p-4"><h2>Reading surface</h2><input className="nexus-field" defaultValue="Example"/><button className="theme-primary">Action</button></section></main><section data-visual-picker><ThemePicker theme="light" onThemeChange={window.setVisualTheme}/></section></>;
}
window.setVisualTheme=theme=>applyAppTheme(document.documentElement,theme,false);
window.visualThemes=themeRegistry.map(t=>t.id);
window.setVisualTheme('light');
createRoot(document.getElementById('root')).render(<App/>);

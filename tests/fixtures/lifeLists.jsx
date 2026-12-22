import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { IndexedDBAdapter } from "../../src/infrastructure/storage/IndexedDBAdapter";
import ToolsOverview from "../../src/components/ToolsOverview";
import TodoView,{initialLifeView} from "../../src/components/TodoView";
import { LanguageProvider } from "../../src/lib/LanguageContext";
import {PageHeader} from "../../src/components/WorkspaceNavigation";
import ConfirmDialog from "../../src/components/ConfirmDialog";
const storage = new IndexedDBAdapter();
await storage.init();
storage.setWorkspaceOwner("life-browser-a");
window.lifeStorage = storage;
function App() {
  const [lifeState,setLifeState]=useState(initialLifeView);
  const [calendarHeader,setCalendarHeader]=useState(null);
  window.openLegacyLife=tab=>setLifeState(previous=>({...previous,tab}));
  const [mode,setMode]=useState("life"), [toolKind,setToolKind]=useState("counter");
  window.showLifeTools=()=>{setToolKind("timer");setMode("tools");};
  const [tasks, setTasks] = useState([]);
  const [owner, setOwner] = useState("life-browser-a");
  useEffect(() => {
    let active = true;
    const load = async () => {
      const pages = await storage.listPages();
      if (active) setTasks(pages);
    };
    window.reloadLifePages = load;
    window.addEventListener('nexus-workspace-changed', load);
    void load();
    return () => { active = false; window.removeEventListener('nexus-workspace-changed', load); };
  }, [owner]);
  window.switchLifeOwner = () => {
    const next = owner === "life-browser-a" ? "life-browser-b" : "life-browser-a";
    storage.setWorkspaceOwner(next);
    setOwner(next);setLifeState(initialLifeView());
  };
  return (
    <LanguageProvider initialLanguage="zh-TW">
      <div className="flex h-dvh min-w-0 flex-col">
        <PageHeader shell primary={mode==="life"&&lifeState.tab!=="health"} feature={mode === "tools" ? "工具" : lifeState.tab === "finance" ? "財務" : lifeState.tab === "health" ? "健康" : "行事曆"} title={mode === "life" && lifeState.tab !== "finance" && lifeState.tab !== "health" ? <div id="life-header-navigation"/> : undefined}
          actions={mode === "life" && lifeState.tab === "calendar" ? <div ref={setCalendarHeader}/> : undefined}/>
        {mode==="tools"?<ToolsOverview storage={storage} pages={tasks} kind={toolKind} onKind={setToolKind} onCreate={()=>{}} onOpen={()=>{}}/>:<TodoView headerIntegrated calendarHeader={calendarHeader}
          key={owner}
          state={lifeState} onStateChange={setLifeState}
          storage={storage}
          pages={tasks}
          onAdoptTask={()=>void window.reloadLifePages()}
          onCreate={async (title,due,fields)=>{await storage.createPage({...fields,kind:"todo",title,due_date:due});await window.reloadLifePages();}}
          onUpdate={async (id,patch)=>{const task=tasks.find(row=>row.id===id);setTasks(current=>current.map(row=>row.id===id?{...row,...patch}:row));await storage.savePage({...task,...patch});}}
          onDelete={async id=>{await storage.deletePage(id);await window.reloadLifePages();}}
          onSelectPage={() => {}}
        />}
        <ConfirmDialog />
      </div>
    </LanguageProvider>
  );
}
createRoot(document.getElementById("root")).render(<App />);

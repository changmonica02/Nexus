import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import EditorPane from '../../src/components/EditorPane';
import {LanguageProvider} from '../../src/lib/LanguageContext';
const text=(type,id,value,attrs={})=>({type,attrs:{id,...attrs},content:[{type:'text',text:value}]});
const legacy={id:'legacy',kind:'quick_note',title:'Quick note',format:'flow',content_text:'Before',content_json:{type:'doc',legacyMarker:{keep:true},content:[text('paragraph','before','Before')]}};
function Demo(){
 const [page,setPage]=useState(legacy);
 const [mountRevision,setMountRevision]=useState(0);
 window.currentNote=page;
 window.loadNote=(id)=>setPage(id==='legacy'?structuredClone(legacy):{...legacy,id,title:'Other note',format:'flow',content_json:{type:'doc',content:[{type:'paragraph'}]}});
 window.reopenCurrentNote=()=>setMountRevision(n=>n+1);
 return <div style={{height:'100vh',display:'flex'}}><EditorPane key={`${page.id}-${mountRevision}`} page={page} attachment={null} pdfUrl={null} pdfLoadError={null} onTitleChange={title=>setPage(p=>({...p,title}))} onTagsChange={()=>{}} onContentChange={({json,text})=>setPage(p=>({...p,content_json:json,content_text:text}))}/></div>;
}
createRoot(document.getElementById('root')).render(<LanguageProvider initialLanguage="zh-TW"><Demo/></LanguageProvider>);


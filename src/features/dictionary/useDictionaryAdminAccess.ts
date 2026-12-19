"use client";
import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '../../infrastructure/supabase/client';
export function useDictionaryAdminAccess(enabled=true){
  const [access,setAccess]=useState<{owner:string;allowed:boolean}|null>(null),[error,setError]=useState('');
  const ownerRef=useRef<string|null>(null);
  useEffect(()=>{const client=getSupabase();if(!client||!enabled)return;let generation=0;let mounted=true;
    const check=async()=>{
      const run=++generation;
      setAccess(null);
      try{
        const [identity,permission]=await Promise.all([client.auth.getUser(),client.rpc('is_ordo_admin')]);
        if(!mounted||run!==generation)return;
        if(identity.error||!identity.data.user){setError('請先從 Nexus 登入。');return;}
        if(permission.error)throw permission.error;
        setError('');
        ownerRef.current=identity.data.user.id;
        setAccess({owner:identity.data.user.id,allowed:permission.data===true});
      }catch{
        if(mounted&&run===generation)setError('無法確認管理權限，請稍後重試。');
      }
    };
    void check();const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{if(event==='INITIAL_SESSION'||event==='TOKEN_REFRESHED'||(session?.user.id===ownerRef.current))return;generation++;ownerRef.current=null;setAccess(null);setTimeout(()=>{if(mounted)void check();},0);});return()=>{mounted=false;generation++;subscription.unsubscribe();};},[enabled]);
return {access:enabled?access:null,error};
}

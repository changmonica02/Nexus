"use client";
import {useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {adminReturnPath} from './adminNavigation';
export default function DictionaryReviewPage({from}:{entryId?:string;from?:string|null}){
 const router=useRouter();
 useEffect(()=>{router.replace(adminReturnPath(from??null));},[router,from]);
 return <p role="status">舊版審核流程已停用，正在返回字典管理。</p>;
}

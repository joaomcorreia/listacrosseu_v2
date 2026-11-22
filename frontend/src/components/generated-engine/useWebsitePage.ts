'use client';
import { useEffect, useState } from 'react';
/** Existing preview/public route prefixes own navigation; no parallel router. */
export function useWebsitePage(base: string, initial = '') {
  const [path,setPath]=useState(initial);
  useEffect(()=>{
    const read=()=>{const current=location.pathname.replace(/\/$/,'');setPath(current.startsWith(base+'/')?current.slice(base.length+1):'');};
    read();window.addEventListener('popstate',read);return()=>window.removeEventListener('popstate',read);
  },[base]);
  const navigate=(next:string, url?:string)=>{setPath(next);if(url) history.pushState(null,'',url);window.scrollTo({top:0,behavior:'instant'});};
  return {path,navigate,setPath};
}

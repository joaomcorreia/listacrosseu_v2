'use client';

import { useEffect, useRef, useState } from 'react';

/** External images remain browser requests, never a server-side image proxy. */
export function cardImageUrl(source: string, size: string): string {
  if (!source.startsWith('/media/') && source !== '/images/eu-map-default-background.png') return source;
  return `/api/listings/card-media/?${new URLSearchParams({source, size})}`;
}

export default function CardImage({source, kind='logo', className='', alt='', enabled=true}: {
  source: string; kind?: 'logo' | 'background'; className?: string; alt?: string; enabled?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const low = cardImageUrl(source, kind==='logo'?'logo64':'card320');
  const high = cardImageUrl(source, kind==='logo'?'logo128':'card640');
  const fallback = failed===source;
  if (!source || !enabled) return null;
  return <img key={source} src={fallback?source:low} srcSet={!fallback && low!==source?`${low} 1x, ${high} 2x`:undefined}
    width={kind==='logo'?64:320} height={kind==='logo'?64:240} alt={alt} loading="lazy" decoding="async"
    className={className} onError={(event)=>{if(!fallback && low!==source)setFailed(source);else event.currentTarget.style.visibility='hidden';}} />;
}

/** Gate media without withholding any of the card's SSR text/links. */
export function useCardInView() {
  const ref=useRef<HTMLElement>(null);
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    const element=ref.current;
    if(!element)return;
    if(!('IntersectionObserver' in window)){setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'200px'});
    observer.observe(element);return()=>observer.disconnect();
  },[]);
  return {ref,visible};
}

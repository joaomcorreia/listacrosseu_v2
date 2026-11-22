"use client";

import { useEffect, useRef, useState } from 'react';

/** Native lazy loading fetches several screens ahead on slow connections. */
export default function CountryThumbnail({ src }: { src: string }) {
  const image = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = image.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '100px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img ref={image} src={visible ? src : undefined} alt="" width={800} height={427} decoding="async" fetchPriority="low" className="absolute inset-0 h-full w-full object-cover" />
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <noscript><img src={src} alt="" width={800} height={427} loading="lazy" className="absolute inset-0 h-full w-full object-cover" /></noscript>
  </>;
}

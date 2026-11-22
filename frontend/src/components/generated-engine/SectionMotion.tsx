'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {entranceFrames,MOTION_REGISTRY,resolvedMotion} from './motion';
import type {Section} from './model';
import './motion.css';

/** Content is visible in SSR/no-JS. Enhancement never installs a hidden initial style. */
export default function SectionMotion({preset,section,children}:{preset:string;section:Section;children:ReactNode}) {
 const ref=useRef<HTMLDivElement>(null),motion=resolvedMotion(preset,section);
 const signature=JSON.stringify(motion);
 useEffect(()=>{
  const root=ref.current;if(!root)return;
  const settings=JSON.parse(signature) as ReturnType<typeof resolvedMotion>;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),animations:Animation[]=[];
  let observer:IntersectionObserver|undefined,frame=0;
  const stop=()=>{observer?.disconnect();animations.splice(0).forEach(a=>a.cancel());root.closest<HTMLElement>('.ge-section')?.style.removeProperty('--ge-parallax');};
  const start=()=>{
   stop();if(reduced.matches)return;
   if(settings.entrance!=='none'&&'IntersectionObserver' in window){
    observer=new IntersectionObserver(entries=>{if(!entries.some(e=>e.isIntersecting))return;observer?.disconnect();
     const cards=[...root.querySelectorAll<HTMLElement>('.ge-menu-item,.ge-gallery-grid>figure,.ge-highlights-grid>*,.ge-faq details')];
     const targets=settings.stagger&&cards.length?cards:[root];
     targets.forEach((target,index)=>{if(target.animate)animations.push(target.animate(entranceFrames(settings.entrance),{duration:settings.duration,delay:settings.delay+Math.min(index,8)*settings.stagger,easing:MOTION_REGISTRY.easings[settings.easing],fill:'backwards'}));});
    },{threshold:.08});observer.observe(root);
   }
  };
  const scroll=()=>{if(reduced.matches||!settings.parallax||!['hero','cta'].includes(section.type)||frame)return;frame=requestAnimationFrame(()=>{frame=0;const sectionRoot=root.closest<HTMLElement>('.ge-section');if(sectionRoot){const y=Math.max(-12,Math.min(12,-sectionRoot.getBoundingClientRect().top*.035));sectionRoot.style.setProperty('--ge-parallax',`${y}px`);}});};
  start();reduced.addEventListener('change',start);
  const replay=(event:Event)=>{if((event as CustomEvent).detail===section.id){root.scrollIntoView({block:'center',behavior:'instant'});start();}};
  window.addEventListener('generated-engine:replay',replay);
  if(settings.parallax){window.addEventListener('scroll',scroll,{passive:true});scroll();}
  return()=>{stop();cancelAnimationFrame(frame);window.removeEventListener('scroll',scroll);window.removeEventListener('generated-engine:replay',replay);reduced.removeEventListener('change',start);};
 },[signature,section.type,section.id]);
 return <div ref={ref} className="ge-container ge-motion" data-parallax={motion.parallax||undefined} data-entrance={motion.entrance} data-button-hover={motion.buttonHover||undefined} data-card-hover={motion.cardHover||undefined} data-image-zoom={motion.imageZoom||undefined}>{children}</div>;
}

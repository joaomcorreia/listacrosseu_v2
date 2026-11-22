import registry from '../../../../shared/generated-website-motion.json';
import type {Section} from './model';
export type Motion = { entrance?:'none'|'fade'|'rise'|'slide-left'|'slide-right'|'zoom'|'soft-reveal'; duration?:number; delay?:number; easing?:'gentle'|'smooth'|'quick'|'dramatic'; stagger?:number; buttonHover?:boolean; cardHover?:boolean; imageZoom?:boolean; parallax?:boolean };
export const MOTION_REGISTRY=registry;
export function resolvedMotion(preset:string,section:Section):Required<Motion> {
  const defaults=registry.templates[preset as keyof typeof registry.templates] || {};
  return {...registry.base,...defaults,...(['header','footer'].includes(section.type)?{entrance:'none'}:{}),...section.motion} as Required<Motion>;
}
export function entranceFrames(entrance:Motion['entrance']):Keyframe[] {
  const transforms:Record<string,string>={rise:'translateY(20px)','slide-left':'translateX(-24px)','slide-right':'translateX(24px)',zoom:'scale(.97)','soft-reveal':'translateY(10px)'};
  return [{opacity:0,transform:transforms[entrance||'none']||'none',...(entrance==='soft-reveal'?{filter:'blur(3px)'}:{})},{opacity:1,transform:'none',filter:'none'}];
}

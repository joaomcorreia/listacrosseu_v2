import type {SectionType,TextTarget,Website} from './model';
export function contentFields(type:SectionType):TextTarget['field'][] {
 if(type==='header')return [];
 if(type==='footer')return ['body'];
 if(type==='hero')return ['eyebrow','title','body','action'];
 if(['cta','contact'].includes(type))return ['title','body','action'];
 if(type==='opening_hours')return ['title','body'];
 return ['eyebrow','title','body'];
}
export function reorderSection(site:Website,id:string,before:string):Website {
 const from=site.sections.findIndex(s=>s.id===id),to=site.sections.findIndex(s=>s.id===before);
 if(from<=0||to<=0||from>=site.sections.length-1||to>=site.sections.length-1||from===to)return site;
 const sections=[...site.sections], [section]=sections.splice(from,1);sections.splice(to,0,section);return {...site,sections};
}

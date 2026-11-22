import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { localProofAllowed } from '@/components/generated-engine/local-access';
import BusinessWebsiteClient from '@/components/generated-engine/BusinessWebsiteClient';
import CreateWebsiteClient from '@/components/generated-engine/CreateWebsiteClient';

export const dynamic='force-dynamic';
export const metadata={title:'Your business website | ListAcrossEU',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{lang:string;businessId:string;view:string;page?:string[]}>}) {
  const {lang,businessId,view,page}=await params;
  if(!localProofAllowed((await headers()).get('host')) || !/^\d+$/.test(businessId) || !['create','editor','preview'].includes(view)) notFound();
  if(page?.length && view!=='preview') notFound();
  return view==='create' ? <CreateWebsiteClient businessId={Number(businessId)} customerLang={lang} /> : <BusinessWebsiteClient initialPage={page?.join('/') || ''} businessId={Number(businessId)} mode={view==='editor'?'editor':'preview'} customerLang={lang} />;
}

'use client';

import { useEffect, useState } from 'react';

import { draftRequest } from './draft-transport';

import { WEBSITE_LANGUAGES, LANGUAGE_NAMES } from './languages';

import type { Language } from './model';

import { getPreset } from './presets';

import './creation.css';



type Options = { exists:boolean; name:string; templates:{id:string;name:string}[]; recommended_preset:string; suggested_language:Language; spoken_languages:string[]; categories:string[]; source_summary:Record<string,number|boolean> };

export default function CreateWebsiteClient({ businessId, customerLang }: { businessId:number; customerLang?:string }) {

  const [step,setStep]=useState(1);

  const [product,setProduct]=useState('single');

  const base=customerLang ? `/${customerLang}/dashboard/website/${businessId}` : `/local-generated-engine/businesses/${businessId}`;

  const back=customerLang ? `/${customerLang}/dashboard/generated-website?business=${businessId}` : '/local-generated-engine/businesses';

  const [options,setOptions] = useState<Options|null>(null);

  const [preset,setPreset] = useState('');

  const [primary,setPrimary] = useState<Language|''>('');

  const [additional,setAdditional] = useState<Language[]>([]);

  const [confirm,setConfirm] = useState(false);

  const [busy,setBusy] = useState(false);

  const [error,setError] = useState('');

  const endpoint = `/api/dashboard/businesses/${businessId}/website/create-v2/`;

  useEffect(() => { void draftRequest('/api/dashboard/auth/').then(() => draftRequest(endpoint)).then((value:Options) => {

    if(value.exists) { location.replace(`${base}/editor`); return; }

    setOptions(value);
    const requested = new URLSearchParams(window.location.search).get('template') || '';
    setPreset(value.templates.some((item) => item.id === requested) ? requested : value.recommended_preset);
  }).catch((failure:Error) => setError(failure.message)); }, [endpoint,businessId,base]);

  return <main className="gw-flow gw-creation"><a href={back}>Back to Website</a><p className="gw-kicker">ListAcrossEU / Website</p><h1>Create your website</h1>{error && <p role="alert">{error}</p>}{options ? <form onSubmit={async (event) => {

    event.preventDefault();if(customerLang && step<3){setStep(step+1);return;}setBusy(true);setError('');

    try { await draftRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({preset,primary,enabled:[primary,...(customerLang&&product==='single'?[]:additional.filter(lang=>lang!==primary))],confirm_content_language:confirm})});location.assign(`${base}/editor`); }

    catch(failure) {setError(failure instanceof Error?failure.message:'Creation failed.');setBusy(false);}

  }}>

    <h2>{options.name}</h2>{customerLang&&<ol className="gw-steps"><li aria-current={step===1?'step':undefined}>1. Template</li><li aria-current={step===2?'step':undefined}>2. Languages</li><li aria-current={step===3?'step':undefined}>3. Create</li></ol>}<p>Start with your claimed business information. This creates a private draft; it does not publish or activate a subscription.</p>

    <p>Available to import: {Object.entries(options.source_summary).map(([key,value])=>`${key}: ${typeof value==='boolean' ? value?'available':'missing' : value}`).join(' · ')}.</p>

    {customerLang && step===1 && <><p>{options.categories.filter(Boolean).join(' / ')} / Choose any design. Your content stays yours.</p><div className="gw-templates">{options.templates.map((item,index)=><button type="button" className="gw-template" aria-pressed={preset===item.id} aria-label={`Choose ${item.name}`} key={item.id} onClick={()=>setPreset(item.id)}><div className={`gw-mini gw-mini-${index}`} style={{background:getPreset(item.id).tokens.background,color:getPreset(item.id).tokens.foreground}} aria-hidden="true"><small>{options.name}</small><div><b>{['Good food. Good company.','Made for your business.','Expertise you can trust.','Every detail matters.','Ready for the road.','Help for your home.','Your next project.','Considered care.','Time for yourself.','A little everyday pleasure.','A different dining experience.','Big flavour. Your way.','Clarity for your next step.','Ideas take shape.','Find something you love.','A place to pause.','Move your way.','A considered cut.','Here for your community.','Local thinking. Fresh perspective.'][index]}</b><i /></div><span>Our story / What we offer</span></div><strong>{item.name}</strong><span>{item.id===options.recommended_preset?'Recommended for your business':'Choose this template'}</span></button>)}</div></>}<div hidden={!!customerLang&&step!==1}><label style={{display:'block',marginBlock:24}}>Template <select aria-label="Creation template" value={preset} onChange={event=>setPreset(event.target.value)}>{options.templates.map(item=><option key={item.id} value={item.id}>{item.name}{item.id===options.recommended_preset?' (recommended)':''}</option>)}</select></label></div>

    <div hidden={!!customerLang&&step!==2}>{customerLang&&<><div className="gw-plans">{[['single','Website - 1 Language','€9.95'],['multi','Website - Up to 4 Languages','€14.95']].map(([value,title,price])=><label key={value}><input type="radio" name="website-product" checked={product===value} onChange={()=>setProduct(value)} />{title}<strong>{price} + VAT/month</strong></label>)}</div><p>Launch prices. Payments are not yet active. Your selection does not activate a subscription.</p></>}<label style={{display:'block',marginBlock:24}}>Primary language <select aria-label="Creation primary language" required={!customerLang||step===2} value={primary} onChange={event=>{setPrimary(event.target.value as Language);setConfirm(false);}}><option value="">Choose explicitly</option>{WEBSITE_LANGUAGES.map(lang=><option key={lang} value={lang}>{LANGUAGE_NAMES[lang]}</option>)}</select></label>

    <p>Suggested source language: {LANGUAGE_NAMES[options.suggested_language] || options.suggested_language}. Spoken business languages are recommendations only: {options.spoken_languages.join(', ')||'not supplied'}.</p>

    {primary && primary!==options.suggested_language && <label><input type="checkbox" required={!customerLang||step===2} checked={confirm} onChange={event=>setConfirm(event.target.checked)} />I confirm the existing source text is in the selected primary language. This action does not translate it.</label>}

    <fieldset hidden={!!customerLang&&product==='single'} style={{marginBlock:24}}><legend>Additional languages (optional, up to three)</legend>{WEBSITE_LANGUAGES.filter(lang=>lang!==primary).map(lang=><label key={lang} style={{display:'inline-block',marginRight:18}}><input type="checkbox" aria-label={`Create language ${lang}`} checked={additional.includes(lang)} disabled={!additional.includes(lang)&&additional.filter(item=>item!==primary).length>=3} onChange={event=>setAdditional(event.target.checked?[...additional,lang]:additional.filter(item=>item!==lang))} />{LANGUAGE_NAMES[lang]}</label>)}</fieldset>

    </div>{customerLang&&step===3&&<p>Ready to create <strong>{options.name}</strong> with {getPreset(preset).name} in {LANGUAGE_NAMES[primary as Language]}{product==='multi'&&additional.length ? ` + ${additional.filter(lang=>lang!==primary).map(lang=>LANGUAGE_NAMES[lang]).join(', ')}` : ''}. Your listing content will be imported once.</p>}<p>Additional languages start blank and need translation. Imported marketing text becomes independent website content. Contact details and hours stay connected to your business; publication remains frozen until you publish changes.</p>

    <div className="gw-actions">{customerLang&&step>1&&<button type="button" disabled={busy} onClick={()=>setStep(step-1)}>Back</button>}<button className="gw-primary" disabled={busy||((!customerLang||step>1)&&!primary)} type="submit">{customerLang&&step<3?'Continue':busy?'Creating…':'Create Website'}</button></div>

  </form>:!error&&<p>Loading your claimed business…</p>}<p><a href={back}>Back to your businesses</a></p></main>;

}


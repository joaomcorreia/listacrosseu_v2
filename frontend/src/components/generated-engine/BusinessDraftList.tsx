'use client';
import { useEffect, useState } from 'react';
import { draftRequest } from './draft-transport';

function WebsiteEntry({business}:{business:{id:number;name:string}}) {
  const [exists,setExists]=useState<boolean|null>(null);
  useEffect(()=>{void draftRequest(`/api/dashboard/businesses/${business.id}/website/create-v2/`).then(value=>setExists(value.exists)).catch(()=>setExists(null));},[business.id]);
  return <li>{exists===null?<span>{business.name} · Checking website…</span>:<><a href={`/local-generated-engine/businesses/${business.id}/${exists?'editor':'create'}`}>{business.name}</a> · {exists?'Edit Website':'Create Website'}</>}</li>;
}

export default function BusinessDraftList() {
  const [businesses, setBusinesses] = useState<{ id: number; name: string }[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { void draftRequest('/api/dashboard/auth/').then((auth) => {
    if (!auth.authenticated) throw new Error('Sign in with your business owner account.');
    return draftRequest('/api/dashboard/businesses/');
  }).then((data) => setBusinesses(data.results)).catch((failure: Error) => setError(failure.message)); }, []);
  return <main style={{ padding: 40, maxWidth: 900 }}><h1>Your private website drafts</h1><p>Create from your claimed business, then edit and publish locally. Payments and production publishing are disabled.</p>{error ? <><p role="alert">{error}</p><a href="/en/login?next=/local-generated-engine/businesses">Sign in</a></> : <><ul>{businesses.map((business) => <WebsiteEntry key={business.id} business={business} />)}</ul><button onClick={async () => { await draftRequest('/api/dashboard/logout/', { method: 'POST' }); setBusinesses([]); setError('Signed out.'); }}>Sign out</button></>}<p><a href="/en/dashboard">Business dashboard</a></p></main>;
}

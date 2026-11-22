"use client";

import { FormEvent, useEffect, useState } from 'react';
import { OperationsNavigation } from '@/components/OperationsAreaClient';
import { djangoMutationFetch } from '@/lib/django-mutation';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';

type Post = { id: number; title: string; slug: string; hero_image_url: string; thumbnail_url: string };
type Page = { count: number; next: string | null; previous: string | null; results: Post[] };
const MAX_BYTES = 10 * 1024 * 1024;

function PostImageCard({ post, lang, onSaved }: { post: Post; lang: string; onSaved: (post: Post) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function select(selected?: File) {
    if (!selected) return;
    setError(''); setMessage('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) {
      setError('Choose a JPEG, PNG or WebP image.'); return;
    }
    if (selected.size > MAX_BYTES) { setError('Choose an image no larger than 10 MB.'); return; }
    setFile(selected);
  }

  async function save(remove = false) {
    if (!remove && !file) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const body = new FormData();
      if (file && !remove) body.append('image', file);
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/blog-posts/${post.id}/image/?lang=${encodeURIComponent(lang)}`, {
        method: remove ? 'DELETE' : 'POST', ...(remove ? {} : { body }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || result.image?.[0] || 'Unable to save the image. Please try again.');
      onSaved(result); setFile(null);
      setMessage(remove ? 'Image removed.' : 'Image saved.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save the image.'); }
    finally { setBusy(false); }
  }

  return <article aria-label={post.title} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-3 flex aspect-[4/3] items-center justify-center overflow-hidden rounded bg-slate-100">
      {preview || post.thumbnail_url ? (
        // Already bounded WebP renditions; blob URLs are temporary local previews.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview || post.thumbnail_url} alt={`${post.title}${file ? ' image preview' : ' current image'}`} width={640} height={480} loading="lazy" className="h-full w-full object-contain" />
      ) : <span className="font-medium text-slate-500">No image</span>}
    </div>
    <h2 className="text-lg font-bold">{post.title}</h2>
    <p className="mb-3 break-all text-xs text-slate-500">#{post.id} · {post.slug}</p>
    <label className="block text-sm font-semibold">{post.hero_image_url ? 'Replace Image' : 'Upload Image'}
      <input aria-label={`${post.hero_image_url ? 'Replace' : 'Upload'} image for ${post.title}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className="mt-2 block w-full text-sm" onChange={(event) => { select(event.target.files?.[0]); event.target.value = ''; }} />
    </label>
    {file && <div className="mt-3 flex gap-3"><button disabled={busy} onClick={() => void save()} className="rounded bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save Image'}</button><button disabled={busy} onClick={() => setFile(null)} className="text-sm underline">Cancel</button></div>}
    {post.hero_image_url && !file && <button disabled={busy} onClick={() => { if (window.confirm(`Remove the featured image from “${post.title}”? The post will be kept.`)) void save(true); }} className="mt-3 text-sm font-semibold text-red-700 underline disabled:opacity-50">Remove Image</button>}
    {message && <p role="status" className="mt-3 text-sm text-green-700">{message}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </article>;
}

export default function OperationsBlogPostsClient({ lang }: { lang: string }) {
  const [data, setData] = useState<Page | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [missing, setMissing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null);
    const params = new URLSearchParams({ lang, page: String(page), q: query, missing_image: missing ? '1' : '0' });
    fetch(`${PUBLIC_API_BASE_URL}/api/operations/blog-posts/?${params}`, { credentials: 'include', cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'Staff access required. Sign in with an administrator account.' : result.detail || 'Unable to load blog posts.');
        setData(result);
      }).catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load blog posts.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [lang, page, query, missing, revision]);
  function searchPosts(event: FormEvent) { event.preventDefault(); setPage(1); setQuery(search.trim()); }

  return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6">
    <header className="mb-6"><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">ListAcross EU / Operations</p><h1 className="mt-1 text-3xl font-bold">Blog Posts</h1><p className="mt-2 text-sm text-slate-600">Manage featured images for existing posts. JPEG, PNG or WebP, up to 10 MB and 20 megapixels. Images are shared across translations.</p></header>
    <OperationsNavigation lang={lang} active="Blog Posts" />
    <form onSubmit={searchPosts} className="mb-5 flex flex-wrap items-center gap-3"><input aria-label="Search posts" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title or slug" className="rounded border px-3 py-2" /><button className="rounded border bg-white px-3 py-2">Search</button><label className="text-sm"><input type="checkbox" checked={missing} onChange={(event) => { setMissing(event.target.checked); setPage(1); }} /> Missing images only</label><button type="button" onClick={() => setRevision((value) => value + 1)} className="text-sm underline">Refresh</button></form>
    {loading && <p role="status">Loading blog posts…</p>}
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
    {data && <><p className="mb-3 text-sm text-slate-600">{data.count} posts · Page {page}</p><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{data.results.map((post) => <PostImageCard key={post.id} post={post} lang={lang} onSaved={(saved) => setData((current) => current ? { ...current, results: current.results.map((item) => item.id === saved.id ? saved : item) } : current)} />)}</div>{!data.results.length && <p>No posts match these filters.</p>}<div className="mt-6 flex gap-4"><button disabled={!data.previous || loading} onClick={() => setPage((value) => value - 1)} className="rounded border bg-white px-3 py-2 disabled:opacity-40">Previous</button><button disabled={!data.next || loading} onClick={() => setPage((value) => value + 1)} className="rounded border bg-white px-3 py-2 disabled:opacity-40">Next</button></div></>}
  </main>;
}

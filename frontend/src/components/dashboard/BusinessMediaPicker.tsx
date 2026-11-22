'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

type Asset = { id: string; url: string; thumbnail_url: string; display_name: string; folder_id: string | null; width: number; height: number };
type Folder = { id: string; name: string };
type Library = { assets: Asset[]; folders: Folder[] };
type Props = { businessId: number; label: string; value?: string; onSelect: (url: string) => void; allowNone?: boolean };

const csrf = () => decodeURIComponent(document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith('csrftoken='))?.split('=').slice(1).join('=') || '');
const buttonClass = 'cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 hover:border-blue-600 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-50';

export default function BusinessMediaPicker({ businessId, label, value = '', onSelect, allowNone = true }: Props) {
  const [open, setOpen] = useState(false);
  const [library, setLibrary] = useState<Library>({ assets: [], folders: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [rename, setRename] = useState('');
  const [selectedFile, setSelectedFile] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const selected = library.assets.find(asset => asset.url === value);
  const shown = useMemo(() => library.assets.filter(asset => (!folder || asset.folder_id === folder) && asset.display_name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [library.assets, folder, query]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBusy(true); setError('');
    fetch(`/api/dashboard/businesses/${businessId}/media-library/`, { credentials: 'include', cache: 'no-store' })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.detail || 'Media library unavailable.'); return body as Library; })
      .then(body => { if (!cancelled) setLibrary(body); })
      .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Media library unavailable.'); })
      .finally(() => { if (!cancelled) setBusy(false); });
    searchRef.current?.focus();
    return () => { cancelled = true; };
  }, [businessId, open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  const close = () => { setOpen(false); setError(''); setMessage(''); openerRef.current?.focus(); };
  const mutate = async (action: string, input: Record<string, string> | File) => {
    setBusy(true); setError(''); setMessage('');
    try {
      const upload = input instanceof File;
      let body: FormData | string;
      if (input instanceof File) {
        const form = new FormData(); form.append('action', action); form.append('image', input);
        body = form;
      } else body = JSON.stringify({ action, ...input });
      const response = await fetch(`/api/dashboard/businesses/${businessId}/media-library/`, {
        method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrf(), ...(!upload ? { 'Content-Type': 'application/json' } : {}) }, body,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Could not update media.');
      const next = result as Library;
      setLibrary(next);
      if (upload) {
        const newest = next.assets.find(asset => !library.assets.some(old => old.id === asset.id));
        if (newest) { onSelect(newest.url); setMessage(`${newest.display_name} uploaded and selected. Save the editor to keep this selection.`); }
      } else setMessage('Media library updated. Image references are unchanged.');
      setNewFolder(''); setRename(''); setSelectedFile('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update media.'); }
    finally { setBusy(false); }
  };

  return <div className="min-w-0">
    <span className="block text-xs font-bold text-slate-700">{label}</span>
    <button ref={openerRef} type="button" onClick={() => setOpen(true)} className={`${buttonClass} mt-1 flex w-full min-w-0 items-center gap-3 text-left`}>
      {value ? <img src={selected?.thumbnail_url || value} alt="" loading="lazy" className="h-12 w-16 shrink-0 rounded object-cover" /> : <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded bg-slate-100 text-xs">None</span>}
      <span className="min-w-0 flex-1 truncate">{selected?.display_name || (value ? 'Selected image' : 'Choose an image')}</span><span aria-hidden="true">Browse</span>
    </button>
    {open && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-2 sm:p-5" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}>
      <section role="dialog" aria-modal="true" aria-label={`Media Library · ${label}`} className="flex max-h-[95dvh] w-full max-w-5xl min-w-0 flex-col overflow-hidden rounded-xl bg-white text-slate-900 shadow-2xl">
        <header className="flex items-center justify-between gap-2 border-b p-3 sm:p-4"><div><h2 className="text-lg font-black">Media Library</h2><p className="text-xs text-slate-600">Images belong to this business. Names and folders never change image URLs.</p></div><button type="button" onClick={close} className={buttonClass} aria-label="Close Media Library">Close</button></header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4 md:flex-row">
          <nav aria-label="Media folders" className="shrink-0 md:w-44"><label className="text-xs font-bold">Folder<select value={folder} onChange={event => setFolder(event.target.value)} className="mt-1 w-full rounded border p-2 md:hidden"><option value="">All media</option>{library.folders.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="mt-2 hidden space-y-1 md:block"><button type="button" onClick={() => setFolder('')} className={`${buttonClass} w-full text-left ${!folder ? 'border-blue-600 bg-blue-50' : ''}`}>All media</button>{library.folders.map(item => <button type="button" key={item.id} onClick={() => setFolder(item.id)} className={`${buttonClass} w-full truncate text-left ${folder === item.id ? 'border-blue-600 bg-blue-50' : ''}`}>{item.name}</button>)}</div>
            <form className="mt-3 flex gap-1" onSubmit={event => { event.preventDefault(); if (newFolder.trim()) void mutate('create_folder', { name: newFolder.trim() }); }}><input aria-label="New folder name" value={newFolder} onChange={event => setNewFolder(event.target.value)} maxLength={80} placeholder="New folder" className="min-w-0 flex-1 rounded border p-2 text-xs" /><button type="submit" disabled={busy || !newFolder.trim()} className={buttonClass}>Add</button></form>
            {folder && <form className="mt-2 flex gap-1" onSubmit={event => { event.preventDefault(); if (rename.trim()) void mutate('rename_folder', { folder_id: folder, name: rename.trim() }); }}><input aria-label="Rename folder" value={rename} onChange={event => setRename(event.target.value)} maxLength={80} placeholder="Rename folder" className="min-w-0 flex-1 rounded border p-2 text-xs" /><button type="submit" disabled={busy || !rename.trim()} className={buttonClass}>Rename</button></form>}
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col"><div className="flex flex-wrap items-end gap-2"><label className="min-w-[150px] flex-1 text-xs font-bold">Search media<input ref={searchRef} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by image name" className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm focus-visible:outline-blue-600" /></label><label className="group relative cursor-pointer rounded-lg border border-blue-700 bg-blue-700 px-3 py-2 text-sm font-bold text-white hover:bg-blue-800 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-600">{busy ? 'Uploading…' : 'Upload image'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} aria-label="Upload image" onChange={event => { const file = event.target.files?.[0]; if (file) { setSelectedFile(file.name); void mutate('upload', file); } event.target.value = ''; }} className="sr-only" /></label></div>
            <p role="status" className="mt-1 min-h-5 text-xs text-slate-600">{selectedFile && `Selected: ${selectedFile}. `}{busy ? 'Working…' : message}</p>{error && <p role="alert" className="mt-1 text-sm font-bold text-red-700">{error}</p>}
            {allowNone && <button type="button" onClick={() => { onSelect(''); setMessage('No image selected. Save the editor to keep this choice.'); }} aria-pressed={!value} className={`${buttonClass} mb-2 ${!value ? 'border-blue-700 bg-blue-50' : ''}`}>No image</button>}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y pr-1" data-media-grid-scroll><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{shown.map(asset => <button type="button" key={asset.id} onClick={() => { onSelect(asset.url); setMessage(`${asset.display_name} selected. Save the editor to keep this choice.`); }} aria-label={`Select ${asset.display_name}`} aria-pressed={asset.url === value} className={`group min-w-0 cursor-pointer overflow-hidden rounded-lg border-2 bg-white text-left hover:border-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${asset.url === value ? 'border-blue-700' : 'border-slate-200'}`}><img src={asset.thumbnail_url} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full bg-slate-100 object-cover" /><span className="block truncate p-2 text-xs font-bold" title={asset.display_name}>{asset.display_name}</span>{!!asset.width && <span className="block px-2 pb-2 text-[11px] text-slate-500">{asset.width} × {asset.height}</span>}</button>)}</div>
            {!busy && !shown.length && <p className="rounded bg-slate-50 p-4 text-sm text-slate-600">No images match. Upload one or choose another folder.</p>}
            {selected && <div className="mt-4 grid gap-2 rounded-lg border bg-slate-50 p-3 sm:grid-cols-2"><form onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); void mutate('rename_asset', { asset_id: selected.id, name: String(data.get('name') || '') }); }}><label className="text-xs font-bold">Display name<input key={selected.id} name="name" defaultValue={selected.display_name} maxLength={100} className="mt-1 w-full rounded border p-2 text-sm" /></label><button type="submit" disabled={busy} className={`${buttonClass} mt-2`}>Rename image</button></form><label className="text-xs font-bold">Move to folder<select value={selected.folder_id || ''} disabled={busy} onChange={event => void mutate('move_asset', { asset_id: selected.id, folder_id: event.target.value })} className="mt-1 w-full rounded border p-2 text-sm"><option value="">All media / no folder</option>{library.folders.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>}</div>
          </div>
        </div>
      </section>
    </div>}
  </div>;
}

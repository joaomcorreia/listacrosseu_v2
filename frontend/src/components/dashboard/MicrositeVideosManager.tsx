'use client';

import { useEffect, useState } from 'react';
type MicrositeVideo = NonNullable<import('@/lib/micrositeVideos').MicroSiteExtras['microsite_videos']>[number] & { originalTitle?: string };
import { MAX_MICROSITE_VIDEOS, normalizeYouTubeChannelUrl } from '@/lib/micrositeVideos';

type ManagedVideo = MicrositeVideo & { url: string };
type Values = { videos: ManagedVideo[]; featuredId: string; channelUrl: string; title: string };
type Props = {
  videos: ManagedVideo[];
  featuredId?: string;
  channelUrl?: string;
  title?: string;
  disabled?: boolean;
  onValidityChange?: (valid: boolean) => void;
  onPendingChange?: (pending: boolean) => void;
  onChange: (values: Values) => void;
};

export function youtubeVideoId(input: string): string | null {
  try {
    const value = input.trim();
    if (!value || value.length > 2048) return null;
    const url = new URL(value.includes('://') ? value : `https://${value}`);
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'youtu.be' || host === 'www.youtu.be') return url.pathname.split('/').filter(Boolean)[0]?.match(/^[A-Za-z0-9_-]{11}$/)?.[0] || null;
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) return null;
    const id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/)?.[1];
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

export default function MicrositeVideosManager({ videos, featuredId = '', channelUrl = '', title = '', disabled = false, onValidityChange, onPendingChange, onChange }: Props) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [channelDraft, setChannelDraft] = useState(channelUrl);
  const [expandedVideoId, setExpandedVideoId] = useState<string | null>(null);
  useEffect(() => setChannelDraft(channelUrl), [channelUrl]);
  const channelInvalid = Boolean(channelDraft.trim() && normalizeYouTubeChannelUrl(channelDraft) === null);
  useEffect(() => { onValidityChange?.(!error && !channelInvalid && !url.trim()); }, [error, channelInvalid, onValidityChange, url]);
  useEffect(() => { onPendingChange?.(Boolean(url.trim() || channelDraft !== channelUrl)); }, [url, channelDraft, channelUrl, onPendingChange]);
  const update = (next: Partial<Values>) => onChange({ videos: next.videos ?? videos, featuredId: next.featuredId ?? featuredId, channelUrl: next.channelUrl ?? channelUrl, title: next.title ?? title });
  const addVideo = () => {
    const id = youtubeVideoId(url);
    if (!id) { setError('Enter a valid YouTube video, Shorts, or share URL.'); return; }
    if (videos.length >= MAX_MICROSITE_VIDEOS) { setError(`You can add up to ${MAX_MICROSITE_VIDEOS} videos.`); return; }
    if (videos.some((video) => video.youtube_id === id)) { setError('This video is already in the list.'); return; }
    const item = { id: crypto.randomUUID(), youtube_id: id, url: `https://www.youtube.com/watch?v=${id}`, title: '', description: '' };
    update({ videos: [...videos, item], featuredId: featuredId || item.id });
    setExpandedVideoId(item.id);
    setUrl(''); setError('');
  };
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (disabled || target < 0 || target >= videos.length) return;
    const reordered = [...videos]; [reordered[index], reordered[target]] = [reordered[target], reordered[index]]; update({ videos: reordered });
  };
  return <section aria-label="MicroSite videos manager" data-video-count={videos.length} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    <div><h2 className="text-lg font-black text-slate-950">Videos</h2><p className="text-sm text-slate-600">Add up to {MAX_MICROSITE_VIDEOS} YouTube links, then save the draft. Publish changes separately when ready.</p></div>
    <label className="mt-4 block text-sm font-semibold text-slate-800">Section title<input disabled={disabled} value={title} maxLength={80} onChange={(event) => update({ title: event.target.value })} placeholder="Videos" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" /></label>
    <div className="mt-4 flex flex-col gap-2 sm:flex-row"><label className="min-w-0 flex-1 text-sm font-semibold text-slate-800">YouTube video URL<input disabled={disabled} aria-label="YouTube video URL" type="url" value={url} onChange={(event) => { setUrl(event.target.value); setError(''); }} placeholder="https://www.youtube.com/watch?v=..." className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" /></label><button type="button" onClick={addVideo} disabled={disabled || videos.length >= MAX_MICROSITE_VIDEOS} className="min-h-11 self-end rounded-lg bg-blue-700 px-5 font-bold text-white hover:bg-blue-800 disabled:opacity-50">Add video</button></div>
    {url.trim() && !error && <p className="mt-2 text-sm text-slate-600">Select Add video before saving this URL to the draft.</p>}
    {(error || channelInvalid) && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error || 'Use a YouTube channel URL such as youtube.com/@yourchannel.'}</p>}
    <ol className="mt-4 space-y-2">{videos.map((video, index) => {
      const expanded = expandedVideoId === video.id;
      const panelId = `microsite-video-${video.id}`;
      const titleLabel = video.title?.trim() || `Video ${index + 1}`;
      return <li key={video.id} className="overflow-hidden rounded-lg border border-slate-200">
        <h3><button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpandedVideoId(expanded ? null : video.id)} className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left font-semibold text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><span className="truncate">{titleLabel}</span><span aria-hidden="true">{expanded ? '−' : '+'}</span></button></h3>
        <div id={panelId} hidden={!expanded} className="grid gap-3 border-t border-slate-200 p-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <img src={`https://i.ytimg.com/vi/${video.youtube_id}/mqdefault.jpg`} alt="" className="aspect-video w-full rounded object-cover" loading="lazy" />
          <div className="min-w-0"><p className="truncate text-xs text-slate-500">{video.url}</p><label className="mt-2 block text-xs font-semibold">Video title<input disabled={disabled} value={video.title || ''} maxLength={160} onChange={(event) => update({ videos: videos.map((item) => item.id === video.id ? { ...item, title: event.target.value } : item) })} className="mt-1 min-h-10 w-full rounded border border-slate-300 px-2 text-sm" /></label><label className="mt-2 block text-xs font-semibold">Description<textarea disabled={disabled} value={video.description || ''} maxLength={500} rows={2} onChange={(event) => update({ videos: videos.map((item) => item.id === video.id ? { ...item, description: event.target.value } : item) })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" /></label>
            <div className="mt-2 flex flex-wrap items-center gap-2"><label className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold"><input disabled={disabled} type="radio" name="microsite-featured-video" checked={featuredId === video.id} onChange={() => update({ featuredId: video.id })} />Featured</label><button type="button" onClick={() => move(index, -1)} disabled={disabled || index === 0} aria-label={`Move video ${index + 1} up`} className="min-h-10 rounded border px-3 text-sm font-bold disabled:opacity-40">Move up</button><button type="button" onClick={() => move(index, 1)} disabled={disabled || index === videos.length - 1} aria-label={`Move video ${index + 1} down`} className="min-h-10 rounded border px-3 text-sm font-bold disabled:opacity-40">Move down</button><button type="button" disabled={disabled} onClick={() => { const remaining = videos.filter((item) => item.id !== video.id); update({ videos: remaining, featuredId: featuredId === video.id ? remaining[0]?.id || '' : featuredId }); if (expanded) setExpandedVideoId(null); }} className="min-h-10 rounded border border-red-300 px-3 text-sm font-bold text-red-700 disabled:opacity-50">Remove</button></div>
          </div>
        </div>
      </li>;
    })}</ol>
    <label className="mt-4 block text-sm font-semibold text-slate-800">YouTube channel link (optional)<input disabled={disabled} type="url" value={channelDraft} onChange={(event) => { const value = event.target.value; setChannelDraft(value); const cleaned = normalizeYouTubeChannelUrl(value); if (!value.trim() || cleaned) { update({ channelUrl: cleaned || '' }); setError(''); } }} onBlur={() => { const cleaned = normalizeYouTubeChannelUrl(channelDraft); if (!channelDraft.trim() || cleaned) { update({ channelUrl: cleaned || '' }); setChannelDraft(cleaned || ''); setError(''); } else setError('Use a YouTube channel URL such as youtube.com/@yourchannel.'); }} placeholder="https://www.youtube.com/@yourchannel" className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" /></label>
    <p className="mt-3 text-xs text-slate-500">Video playback loads only after a visitor presses Play.</p>
  </section>;
}

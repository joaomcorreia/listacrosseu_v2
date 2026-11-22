export type MicroSiteExtras = {
  about_rich?: string;
  why_choose_items?: { id: string; title: string; description: string }[];
  microsite_videos?: { id: string; youtube_id: string; url: string; title?: string; original_title?: string; description?: string }[];
  microsite_featured_video_id?: string;
  youtube_channel_url?: string;
  videos_section_title?: string;
};

export const MAX_MICROSITE_VIDEOS = 12;

export function normalizeYouTubeChannelUrl(input: string): string | null {
  if (!input.trim()) return '';
  try {
    const url = new URL(input.includes('://') ? input : `https://${input}`);
    if (url.protocol !== 'https:' || !['youtube.com', 'www.youtube.com'].includes(url.hostname.toLowerCase())) return null;
    if (!/^\/(?:@[A-Za-z0-9_.-]{1,100}|(?:channel|c|user)\/[A-Za-z0-9_.-]{1,100})\/?$/.test(url.pathname)) return null;
    return `https://www.youtube.com${url.pathname.replace(/\/$/, '')}`;
  } catch { return null; }
}

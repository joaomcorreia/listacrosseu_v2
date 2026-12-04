export const SOCIAL_NETWORKS = [
  { key: 'facebook', label: 'Facebook', mark: 'f', hosts: ['facebook.com', 'fb.com'] },
  { key: 'instagram', label: 'Instagram', mark: '◎', hosts: ['instagram.com'] },
  { key: 'linkedin', label: 'LinkedIn', mark: 'in', hosts: ['linkedin.com'] },
  { key: 'youtube', label: 'YouTube', mark: '▶', hosts: ['youtube.com', 'youtu.be'] },
  { key: 'tiktok', label: 'TikTok', mark: '♪', hosts: ['tiktok.com'] },
  { key: 'x', label: 'X / Twitter', mark: '𝕏', hosts: ['x.com', 'twitter.com'] },
  { key: 'pinterest', label: 'Pinterest', mark: 'P', hosts: ['pinterest.com'] },
] as const;
export type SocialKey = typeof SOCIAL_NETWORKS[number]['key'];
export type SocialLinks = Partial<Record<SocialKey, string>>;

export function externalBusinessUrl(value?: string | null, network?: SocialKey): string | null {
  const raw = String(value || '').trim();
  if (!raw || /[\s\u0000-\u001f\\]/.test(raw) || raw.startsWith('/') || raw.startsWith('.')) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    const labels = host.split('.');
    const validDomain = labels.length >= 2 && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) && !labels.every((label) => /^\d+$/.test(label));
    if (!['http:', 'https:'].includes(url.protocol) || !validDomain || url.username || url.password || url.port || /\.(?:local|localhost|test|invalid)$/.test(host)) return null;
    if (network) {
      const allowed = SOCIAL_NETWORKS.find((item) => item.key === network)?.hosts || [];
      if (!allowed.some((domain) => host === domain || host.endsWith(`.${domain}`))) return null;
    }
    return url.toString();
  } catch { return null; }
}

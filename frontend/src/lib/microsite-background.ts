type BackgroundUploadResponse = {
  background_image?: string;
  claimed_listing_draft?: {
    background_image?: string;
    microsite_backgrounds?: Record<string, string>;
    microsite_appearance?: Record<string, { background_image?: string }>;
  };
};

export function resolveBackgroundUploadUrl(data: BackgroundUploadResponse, section: string): string {
  if (section === 'business') {
    return data.background_image || data.claimed_listing_draft?.background_image || '';
  }
  return data.claimed_listing_draft?.microsite_appearance?.[section]?.background_image
    || data.claimed_listing_draft?.microsite_backgrounds?.[section]
    || '';
}

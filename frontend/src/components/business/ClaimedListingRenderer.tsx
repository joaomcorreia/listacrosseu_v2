import SinglePageClaimedMicroSite from './SinglePageClaimedMicroSite';

export type ClaimedListingViewData = {
  name: string;
  description?: string;
  section_1_title?: string;
  description_2?: string;
  section_2_title?: string;
  description_3?: string;
  section_3_title?: string;
  logo_url?: string;
  image_url?: string;
  gallery_images?: string[];
  background_image?: string;
  about_image?: string;
  about_image_disabled?: boolean;
  phone?: string;
  website?: string;
  contact_email?: string;
  whatsapp_number?: string;
  address?: string;
  address_line1?: string;
  postal_code?: string;
  region?: string;
  languages?: string[];
  accent_color?: string;
  overlay_color?: string;
  overlay_opacity?: number;
  card_background_color?: string;
  card_text_color?: string;
  card_secondary_text_color?: string;
  visibility?: Record<string, boolean>;
  services?: Array<{ name?: string; description?: string }>;
  products?: Array<{ id?: string; name?: string; description?: string }>;
  microsite_services?: Array<{ id?: string; name?: string; description?: string }>;
  opening_hours?: Array<{ day?: string; hours?: string }>;
  faq_items?: Array<{ question?: string; answer?: string }>;
  section_enabled?: Record<string, boolean>;
  microsite_backgrounds?: Record<string, string>;
  microsite_defaults?: Record<string, import('@/lib/micrositeAppearance').PublishedMicrositeAppearance>;
  microsite_page_order?: import('@/lib/microsite-page-order').MicrositePageId[] | null;
  microsite_page_order_default?: import('@/lib/microsite-page-order').MicrositePageId[];
  category?: { id?: number; name: string; localized_name?: string } | null;
  additional_categories?: Array<{ id?: number; name: string; localized_name?: string }>;
  business_type?: string;
  city?: { name: string; localized_name?: string } | null;
  country?: { name: string; code?: string; localized_name?: string } | null;
  site_languages?: { primary?: string; ready?: string[]; legacy_language_unknown?: boolean };
  localized_paths?: Record<string, string>;
  microsite_appearance?: Record<string, import('@/lib/micrositeAppearance').PublishedMicrositeAppearance>;
};

export default function ClaimedListingRenderer({ listing, lang = 'en', preview = false, onMicroSiteLanguageChange }: { listing: ClaimedListingViewData; lang?: string; preview?: boolean; onMicroSiteLanguageChange?: (language: string) => void }) {
  // Preview and public output intentionally share the same read-only layout.
  // Keep the prop for existing callers, but do not create a second visual
  // representation for previews.
  void preview;
  return <SinglePageClaimedMicroSite listing={{ ...listing, visibility: listing.visibility || {} }} lang={lang} onMicroSiteLanguageChange={onMicroSiteLanguageChange} />;
}

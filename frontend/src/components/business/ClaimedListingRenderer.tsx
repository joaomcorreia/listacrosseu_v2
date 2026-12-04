import SinglePageClaimedMicroSite from './SinglePageClaimedMicroSite';
import type { RegisteredMicrositePageId } from '@/lib/microsite-page-order';

type MicroSiteCategory = {
  id?: number;
  name: string;
  slug?: string;
  localized_name?: string;
  localized_slug?: string;
  is_public?: boolean;
  visibility_mode?: string;
  directory_link_eligible?: boolean;
};

export type ClaimedListingViewData = import('@/lib/micrositeVideos').MicroSiteExtras & {
  name: string;
  canonical_path?: string;
  is_owner_preview?: boolean;
  description?: string;
  section_1_title?: string;
  description_2?: string;
  section_2_title?: string;
  description_3?: string;
  section_3_title?: string;
  microsite_section_titles?: Record<string, string>;
  microsite_menu_labels?: Record<string, string>;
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
  social_links?: Record<string, string>;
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
  microsite_timezone?: string;
  faq_items?: Array<{ question?: string; answer?: string }>;
  section_enabled?: Record<string, boolean>;
  microsite_backgrounds?: Record<string, string>;
  microsite_defaults?: Record<string, import('@/lib/micrositeAppearance').PublishedMicrositeAppearance>;
  microsite_page_order?: import('@/lib/microsite-page-order').MicrositePageId[] | null;
  microsite_page_order_default?: import('@/lib/microsite-page-order').MicrositePageId[];
  category?: MicroSiteCategory | null;
  additional_categories?: Array<MicroSiteCategory>;
  business_type?: string;
  city?: { name: string; localized_name?: string } | null;
  country?: { name: string; code?: string; localized_name?: string } | null;
  site_languages?: { primary?: string; ready?: string[]; legacy_language_unknown?: boolean };
  localized_paths?: Record<string, string>;
  microsite_appearance?: Record<string, import('@/lib/micrositeAppearance').PublishedMicrositeAppearance>;
  microsite_contact_map_enabled?: boolean;
  microsite_contact_qr_enabled?: boolean;
};

export default function ClaimedListingRenderer({ listing, lang = 'en', categoryLinkLang = lang, preview = false, allowEditorSections = false, initialSection, onPageChange, onMicroSiteLanguageChange,  }: { listing: ClaimedListingViewData; lang?: string; categoryLinkLang?: string; preview?: boolean; allowEditorSections?: boolean; initialSection?: RegisteredMicrositePageId; onPageChange?: (section: RegisteredMicrositePageId) => void; onMicroSiteLanguageChange?: (language: string) => void }) {
  // Preview and public output intentionally share the same read-only layout.
  // Keep the prop for existing callers, but do not create a second visual
  // representation for previews.
  void preview;
  return <SinglePageClaimedMicroSite listing={{ ...listing, visibility: listing.visibility || {}, is_owner_preview: allowEditorSections }} lang={lang} categoryLinkLang={categoryLinkLang} editorPreview={allowEditorSections} initialSection={initialSection} onPageChange={onPageChange} onMicroSiteLanguageChange={onMicroSiteLanguageChange} />;
}

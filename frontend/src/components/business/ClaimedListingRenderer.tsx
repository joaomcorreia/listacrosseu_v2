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
  opening_hours?: Array<{ day?: string; hours?: string }>;
  faq_items?: Array<{ question?: string; answer?: string }>;
  section_enabled?: Record<string, boolean>;
  microsite_backgrounds?: Record<string, string>;
  microsite_appearance?: Record<string, { background_image?: string; background_color?: string; overlay_color?: string; overlay_opacity?: number; border_color?: string }>;
  category?: { id?: number; name: string; localized_name?: string } | null;
  additional_categories?: Array<{ id?: number; name: string; localized_name?: string }>;
  business_type?: string;
  city?: { name: string; localized_name?: string } | null;
  country?: { name: string; code?: string; localized_name?: string } | null;
};

export default function ClaimedListingRenderer({ listing, lang = 'en', preview = false }: { listing: ClaimedListingViewData; lang?: string; preview?: boolean }) {
  // Preview and public output intentionally share the same read-only layout.
  // Keep the prop for existing callers, but do not create a second visual
  // representation for previews.
  void preview;
  return <SinglePageClaimedMicroSite listing={{ ...listing, visibility: listing.visibility || {} }} lang={lang} />;
}

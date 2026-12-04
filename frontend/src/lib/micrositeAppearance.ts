export type PublishedMicrositeAppearance = {
  available_to_businesses?: boolean;
  heading_color?: string;
  body_text_color?: string;
  link_color?: string;
  link_hover_color?: string;
  /** Legacy single color retained for older settings and owner overrides. */
  text_color?: string;
  border_width?: number;
  background_mode?: 'color' | 'image' | 'gradient';
  gradient_color_1?: string;
  gradient_color_2?: string;
  gradient_direction?: 'to right' | 'to bottom' | 'to bottom right';
  background_image?: string;
  background_color?: string;
  overlay_color?: string;
  overlay_opacity?: number;
  border_color?: string;
};

type AppearanceSource = {
  background_image?: string;
  image_url?: string;
  overlay_color?: string;
  overlay_opacity?: number;
  accent_color?: string;
  microsite_backgrounds?: Record<string, string>;
  microsite_appearance?: Record<string, PublishedMicrositeAppearance>;
  microsite_defaults?: Record<string, PublishedMicrositeAppearance>;
  /** Legacy claimed snapshot data still returned by older public payloads. */
  premium_sidebar?: {
    _claimed_listing?: {
      published?: {
        background_image?: string;
      };
    };
  };
};

const validColor = (value: string | undefined, fallback: string) =>
  /^#[0-9a-f]{6}$/i.test(value || '') ? value! : fallback;

export const DEFAULT_CLAIMED_BUSINESS_BACKGROUND = '/images/eu-map-default-background.png';
export const DEFAULT_CLAIMED_CONTACT_BACKGROUND_COLOR = '#0F172A';

const MICROSITE_BACKGROUND_OVERRIDE_KEYS = [
  'background_mode',
  'background_image',
  'background_color',
  'gradient_color_1',
  'gradient_color_2',
  'gradient_direction',
] as const;

/** Remove only a section's background customization, preserving its other appearance overrides. */
export function removeMicrositeBackgroundOverride(
  source: Pick<AppearanceSource, 'microsite_backgrounds' | 'microsite_appearance'>,
  section: string,
): Pick<AppearanceSource, 'microsite_backgrounds' | 'microsite_appearance'> {
  const backgrounds = { ...(source.microsite_backgrounds || {}) };
  delete backgrounds[section];

  const appearances = { ...(source.microsite_appearance || {}) };
  if (appearances[section]) {
    const appearance = { ...appearances[section] };
    for (const key of MICROSITE_BACKGROUND_OVERRIDE_KEYS) delete appearance[key];
    if (Object.keys(appearance).length) appearances[section] = appearance;
    else delete appearances[section];
  }

  return { microsite_backgrounds: backgrounds, microsite_appearance: appearances };
}


/** Resolve the same published section appearance used by the microsite renderer. */
export function resolvePublishedMicrositeAppearance(
  source: AppearanceSource,
  section: string,
): PublishedMicrositeAppearance & Required<Pick<PublishedMicrositeAppearance, 'background_image' | 'background_color' | 'overlay_color' | 'overlay_opacity' | 'border_color'>> {
  const selected = source.microsite_appearance?.[section] || {};
  const platform = source.microsite_defaults?.[section] || {};
  const selectedImage = selected.background_image || source.microsite_backgrounds?.[section] || '';
  // Public serializers flatten legacy published snapshots to background_image,
  // while some older payloads retain the original premium_sidebar container.
  // Both are published values; never read the draft for public appearance.
  const legacyPublishedImage = source.background_image
    || source.premium_sidebar?._claimed_listing?.published?.background_image
    || '';
  const hasSelectedColor = Boolean(validColor(selected.background_color, ''));
  const selectedModeSuppressesImages = selected.background_mode === 'color' || selected.background_mode === 'gradient';
  const platformHasColor = Boolean(validColor(platform.background_color, ''));
  const platformModeSuppressesImages = !selected.background_mode && !hasSelectedColor && (
    platform.background_mode === 'color'
    || platform.background_mode === 'gradient'
    || (!platform.background_image && platformHasColor)
  );
  // A custom color is an intentional newer appearance selection and therefore
  // must win over a legacy image when no newer image was selected.
  const inheritedImage = section === 'business'
    ? legacyPublishedImage || platform.background_image
    : platform.background_image || legacyPublishedImage;
  const suppressInheritedImages = selectedModeSuppressesImages || hasSelectedColor || platformModeSuppressesImages;
  const resolvedImage = selectedModeSuppressesImages ? '' : selectedImage || (suppressInheritedImages ? '' : inheritedImage) || (section === 'business' && !suppressInheritedImages ? DEFAULT_CLAIMED_BUSINESS_BACKGROUND : '');
  const backgroundMode = selected.background_mode
    || (selectedImage ? 'image' : hasSelectedColor ? 'color' : undefined)
    || platform.background_mode
    || (platform.background_image ? 'image' : platformHasColor ? 'color' : undefined)
    || (legacyPublishedImage ? 'image' : section === 'business' ? 'image' : undefined);
  const headingColor = validColor(selected.heading_color, validColor(selected.text_color, validColor(platform.heading_color, validColor(platform.text_color, '#FFFFFF'))));
  const bodyTextColor = validColor(selected.body_text_color, validColor(selected.text_color, validColor(platform.body_text_color, validColor(platform.text_color, '#FFFFFF'))));
  const linkColor = validColor(selected.link_color, validColor(platform.link_color, bodyTextColor));
  const linkHoverColor = validColor(selected.link_hover_color, validColor(platform.link_hover_color, bodyTextColor));
  return {
    background_mode: backgroundMode,
    gradient_color_1: selected.gradient_color_1 || platform.gradient_color_1,
    gradient_color_2: selected.gradient_color_2 || platform.gradient_color_2,
    gradient_direction: selected.gradient_direction || platform.gradient_direction,
    border_width: selected.border_width ?? platform.border_width,
    text_color: selected.text_color || platform.text_color,
    heading_color: headingColor,
    body_text_color: bodyTextColor,
    link_color: linkColor,
    link_hover_color: linkHoverColor,
    background_image: resolvedImage,
    background_color: validColor(selected.background_color, validColor(platform.background_color, DEFAULT_CLAIMED_CONTACT_BACKGROUND_COLOR)),
    overlay_color: validColor(selected.overlay_color, validColor(platform.overlay_color, validColor(source.overlay_color, '#0F172A'))),
    overlay_opacity: Math.max(0, Math.min(1, selected.overlay_opacity ?? platform.overlay_opacity ?? source.overlay_opacity ?? 0.72)),
    border_color: validColor(selected.border_color, validColor(platform.border_color, validColor(source.accent_color, '#2563EB'))),
  };
}

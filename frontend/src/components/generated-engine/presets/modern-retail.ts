import type { Preset } from '../model';

/** Presentation only: no template-specific business content. */
export const MODERN_RETAIL: Preset = {
  "id": "modern-retail-v2",
  "name": "Modern Retail / Shop",
  "tokens": {
    "background": "#f5f7f4",
    "foreground": "#253b31",
    "accent": "#386442",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "600",
    "border": "#cdd2cb",
    "radius": "0px",
    "maxWidth": "1320px",
    "sectionSpace": "clamp(48px,7vw,96px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "compact",
      "appearance": {}
    },
    {
      "type": "hero",
      "variant": "retail-display",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "retail-modules",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "split",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "retail-gallery",
      "appearance": {}
    },
    {
      "type": "highlights",
      "variant": "value-columns",
      "appearance": {}
    },
    {
      "type": "opening_hours",
      "variant": "compact-hours",
      "appearance": {}
    },
    {
      "type": "contact",
      "variant": "office-split",
      "appearance": {}
    },
    {
      "type": "faq",
      "variant": "ruled-split",
      "appearance": {}
    },
    {
      "type": "cta",
      "variant": "solid-split",
      "appearance": {
        "background": "#253b31",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#253b31",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

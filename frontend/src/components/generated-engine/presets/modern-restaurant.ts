import type { Preset } from '../model';

/** Presentation only; all business content remains shared. */
export const MODERN_RESTAURANT: Preset = {
  "id": "modern-restaurant-v2",
  "name": "Modern Restaurant",
  "tokens": {
    "background": "#f3f3ef",
    "foreground": "#202823",
    "accent": "#6c5736",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "600",
    "border": "#d6c9b6",
    "radius": "0px",
    "maxWidth": "1320px",
    "sectionSpace": "clamp(52px,8vw,110px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "compact",
      "appearance": {}
    },
    {
      "type": "hero",
      "variant": "dining-cinema",
      "appearance": {
        "background": "#202823",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "services",
      "variant": "dining-introduction",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "framed-split",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "dining-showcase",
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
        "background": "#202823",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#202823",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

import type { Preset } from '../model';

/** Presentation only; all business content remains shared. */
export const CAFE_BAKERY: Preset = {
  "id": "cafe-bakery-v2",
  "name": "Café / Bakery",
  "tokens": {
    "background": "#fff7e9",
    "foreground": "#583c2c",
    "accent": "#a95731",
    "headingFont": "Georgia, Times New Roman, serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "400",
    "border": "#d6c9b6",
    "radius": "0px",
    "maxWidth": "1320px",
    "sectionSpace": "clamp(44px,6vw,80px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "compact",
      "appearance": {}
    },
    {
      "type": "hero",
      "variant": "cafe-welcome",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "bakery-shelves",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "quiet-editorial",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "cafe-moments",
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
        "background": "#583c2c",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#583c2c",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

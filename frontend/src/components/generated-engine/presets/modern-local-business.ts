import type { Preset } from '../model';

/** Presentation only; business facts and translations remain shared. */
export const MODERN_LOCAL_BUSINESS: Preset = {
  "id": "modern-local-business-v2",
  "name": "Modern Local Business",
  "tokens": {
    "background": "#f2f5f3",
    "foreground": "#223e3a",
    "accent": "#4a665d",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "750",
    "border": "#9caaa1",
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
      "variant": "local-modular",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "local-modules",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "split",
      "appearance": {}
    },
    {
      "type": "highlights",
      "variant": "value-columns",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "local-showcase",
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
        "background": "#273c35",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#273c35",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

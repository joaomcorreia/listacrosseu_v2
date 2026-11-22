import type { Preset } from '../model';

/** Presentation only; business facts and translations remain shared. */
export const BARBER_GROOMING: Preset = {
  "id": "barber-grooming-v2",
  "name": "Barber / Grooming",
  "tokens": {
    "background": "#242323",
    "foreground": "#f1e8d9",
    "accent": "#d1ac76",
    "headingFont": "Georgia, Times New Roman, serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "600",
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
      "variant": "grooming-editorial",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "grooming-list",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "split",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "grooming-gallery",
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

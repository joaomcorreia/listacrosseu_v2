import type { Preset } from '../model';

/** Presentation only: content and media remain in the shared document. */
export const BEAUTY_WELLNESS: Preset = {
  "id": "beauty-wellness-v2",
  "name": "Beauty / Wellness",
  "tokens": {
    "background": "#fbf5f2",
    "foreground": "#4d303b",
    "accent": "#914c64",
    "headingFont": "Georgia, Times New Roman, serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "400",
    "border": "#d4cbc1",
    "radius": "0px",
    "maxWidth": "1320px",
    "sectionSpace": "clamp(48px, 7vw, 100px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "compact",
      "appearance": {}
    },
    {
      "type": "hero",
      "variant": "studio-portrait",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "treatment-tiles",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "quiet-editorial",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "studio-gallery",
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
        "background": "#4d303b",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#4d303b",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

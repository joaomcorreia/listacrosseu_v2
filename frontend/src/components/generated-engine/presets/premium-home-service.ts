import type { Preset } from '../model';

/** Presentation only: content and media remain in the shared document. */
export const PREMIUM_HOME_SERVICE: Preset = {
  "id": "premium-home-service-v2",
  "name": "Premium Home Service",
  "tokens": {
    "background": "#f6f2ea",
    "foreground": "#343e35",
    "accent": "#705a3a",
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
      "variant": "premium-portrait",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "signature-rows",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "quiet-editorial",
      "appearance": {}
    },
    {
      "type": "highlights",
      "variant": "process-steps",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "curated-gallery",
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
        "background": "#343e35",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#343e35",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

import type { Preset } from '../model';

/** Presentation only; business facts and translations remain shared. */
export const LOCAL_BUSINESS_CLASSIC: Preset = {
  "id": "local-business-classic-v2",
  "name": "Local Business Classic",
  "tokens": {
    "background": "#faf9f5",
    "foreground": "#2d4656",
    "accent": "#416787",
    "headingFont": "Georgia, Times New Roman, serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "400",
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
      "variant": "classic-welcome",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "classic-services",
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
      "variant": "classic-gallery",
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

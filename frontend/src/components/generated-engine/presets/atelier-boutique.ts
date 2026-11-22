import type { Preset } from '../model';

/** Presentation defaults only. Owner content stays in the website document. */
export const ATELIER_BOUTIQUE: Preset = {
  "id": "atelier-boutique-v2",
  "name": "Atelier Boutique",
  "tokens": {
    "background": "#fffdf9",
    "foreground": "#403329",
    "accent": "#966342",
    "headingFont": "Georgia, Times New Roman, serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "400",
    "border": "#dfd3c4",
    "radius": "0px",
    "maxWidth": "1240px",
    "sectionSpace": "clamp(48px, 6vw, 82px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "stacked-brand",
      "enabled": true,
      "appearance": {
        "background": "#fffdf9"
      }
    },
    {
      "type": "hero",
      "variant": "inset-window",
      "enabled": true,
      "appearance": {
        "background": "#eee4d8",
        "overlay": 0
      }
    },
    {
      "type": "services",
      "variant": "catalogue",
      "enabled": true,
      "appearance": {
        "background": "#fffdf9"
      }
    },
    {
      "type": "about",
      "variant": "quiet-editorial",
      "enabled": true,
      "appearance": {
        "background": "#f3eae0"
      }
    },
    {
      "type": "gallery",
      "variant": "editorial-strip",
      "enabled": true,
      "appearance": {
        "background": "#fffdf9"
      }
    },
    {
      "type": "highlights",
      "variant": "numbered",
      "enabled": true,
      "appearance": {
        "background": "#f3eae0"
      }
    },
    {
      "type": "opening_hours",
      "variant": "compact-hours",
      "enabled": true,
      "appearance": {
        "background": "#fffdf9"
      }
    },
    {
      "type": "faq",
      "variant": "ruled-split",
      "enabled": true,
      "appearance": {
        "background": "#f3eae0"
      }
    },
    {
      "type": "cta",
      "variant": "solid-split",
      "enabled": true,
      "appearance": {
        "background": "#403329",
        "foreground": "#ffffff",
        "image": "",
        "overlay": 0
      }
    },
    {
      "type": "contact",
      "variant": "office-split",
      "enabled": true,
      "appearance": {
        "background": "#fffdf9"
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "enabled": true,
      "appearance": {
        "background": "#f3eae0"
      }
    }
  ]
};

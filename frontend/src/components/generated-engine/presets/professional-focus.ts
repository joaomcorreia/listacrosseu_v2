import type { Preset } from '../model';

/** Presentation defaults only. Owner content stays in the website document. */
export const PROFESSIONAL_FOCUS: Preset = {
  "id": "professional-focus-v2",
  "name": "Professional Focus",
  "tokens": {
    "background": "#ffffff",
    "foreground": "#152e3d",
    "accent": "#246e77",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "700",
    "border": "#d8e0e4",
    "radius": "0px",
    "maxWidth": "1240px",
    "sectionSpace": "clamp(52px, 6vw, 84px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "compact",
      "enabled": true,
      "appearance": {
        "background": "#ffffff"
      }
    },
    {
      "type": "hero",
      "variant": "centered-photo",
      "enabled": true,
      "appearance": {
        "background": "#152e3d",
        "foreground": "#ffffff",
        "overlay": 0.64
      }
    },
    {
      "type": "services",
      "variant": "photo-panels",
      "enabled": true,
      "appearance": {
        "background": "#ffffff"
      }
    },
    {
      "type": "about",
      "variant": "faceted-right",
      "enabled": true,
      "appearance": {
        "background": "#f1f5f5"
      }
    },
    {
      "type": "highlights",
      "variant": "value-columns",
      "enabled": true,
      "appearance": {
        "background": "#152e3d",
        "foreground": "#ffffff"
      }
    },
    {
      "type": "gallery",
      "variant": "project-grid",
      "enabled": true,
      "appearance": {
        "background": "#ffffff"
      }
    },
    {
      "type": "faq",
      "variant": "ruled-split",
      "enabled": true,
      "appearance": {
        "background": "#f1f5f5"
      }
    },
    {
      "type": "cta",
      "variant": "solid-split",
      "enabled": true,
      "appearance": {
        "background": "#152e3d",
        "foreground": "#ffffff",
        "image": "",
        "overlay": 0
      }
    },
    {
      "type": "opening_hours",
      "variant": "compact-hours",
      "enabled": true,
      "appearance": {
        "background": "#ffffff"
      }
    },
    {
      "type": "contact",
      "variant": "office-split",
      "enabled": true,
      "appearance": {
        "background": "#f1f5f5"
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "enabled": true,
      "appearance": {
        "background": "#ffffff"
      }
    }
  ]
};

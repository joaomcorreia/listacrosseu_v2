import type { Preset } from '../model';

/** Presentation defaults only. Owner content stays in the website document. */
export const GARAGE_WORKS: Preset = {
  "id": "garage-works-v2",
  "name": "Garage Works",
  "tokens": {
    "background": "#ffffff",
    "foreground": "#181b1d",
    "accent": "#956100",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "800",
    "border": "#d5d5d1",
    "radius": "0px",
    "maxWidth": "1280px",
    "sectionSpace": "clamp(48px, 6vw, 80px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "industrial-nav",
      "enabled": true,
      "appearance": {
        "background": "#181b1d",
        "foreground": "#ffffff"
      }
    },
    {
      "type": "hero",
      "variant": "industrial-split",
      "enabled": true,
      "appearance": {
        "background": "#181b1d",
        "foreground": "#ffffff",
        "overlay": 0
      }
    },
    {
      "type": "highlights",
      "variant": "compact-band",
      "enabled": true,
      "appearance": {
        "background": "#f4c641"
      }
    },
    {
      "type": "services",
      "variant": "workshop-cards",
      "enabled": true,
      "appearance": {
        "background": "#ffffff"
      }
    },
    {
      "type": "about",
      "variant": "framed-split",
      "enabled": true,
      "appearance": {
        "background": "#f1f1ee"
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
      "type": "cta",
      "variant": "solid-split",
      "enabled": true,
      "appearance": {
        "background": "#181b1d",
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
        "background": "#f4c641"
      }
    },
    {
      "type": "faq",
      "variant": "ruled-split",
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
        "background": "#f1f1ee"
      }
    },
    {
      "type": "footer",
      "variant": "industrial-nav",
      "enabled": true,
      "appearance": {
        "background": "#181b1d",
        "foreground": "#ffffff"
      }
    }
  ]
};

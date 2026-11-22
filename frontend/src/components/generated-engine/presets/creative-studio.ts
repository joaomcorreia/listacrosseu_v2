import type { Preset } from '../model';

/** Presentation only: no template-specific business content. */
export const CREATIVE_STUDIO: Preset = {
  "id": "creative-studio-v2",
  "name": "Creative Studio / Agency",
  "tokens": {
    "background": "#f7f5ef",
    "foreground": "#262324",
    "accent": "#864226",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "700",
    "border": "#cdd2cb",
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
      "variant": "creative-canvas",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "studio-capabilities",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "portfolio-mosaic",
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
      "type": "faq",
      "variant": "ruled-split",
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
      "type": "cta",
      "variant": "solid-split",
      "appearance": {
        "background": "#262324",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#262324",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

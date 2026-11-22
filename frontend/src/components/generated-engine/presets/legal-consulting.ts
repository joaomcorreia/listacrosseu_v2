import type { Preset } from '../model';

/** Presentation only: no template-specific business content. */
export const LEGAL_CONSULTING: Preset = {
  "id": "legal-consulting-v2",
  "name": "Legal / Consulting",
  "tokens": {
    "background": "#f8f6f0",
    "foreground": "#253943",
    "accent": "#80653c",
    "headingFont": "Georgia, Times New Roman, serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "400",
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
      "variant": "practice-introduction",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "expertise-ledger",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "framed-split",
      "appearance": {}
    },
    {
      "type": "highlights",
      "variant": "process-steps",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "practice-gallery",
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
        "background": "#253943",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#253943",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

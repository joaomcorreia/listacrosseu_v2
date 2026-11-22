import type { Preset } from '../model';

/** Presentation only: content and media remain in the shared document. */
export const CONTRACTOR_CONSTRUCTION: Preset = {
  "id": "contractor-construction-v2",
  "name": "Contractor / Construction",
  "tokens": {
    "background": "#f4f3ef",
    "foreground": "#242c32",
    "accent": "#956022",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "800",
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
      "variant": "project-banner",
      "appearance": {
        "background": "#242c32",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "services",
      "variant": "capability-rows",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "featured-projects",
      "appearance": {}
    },
    {
      "type": "highlights",
      "variant": "process-steps",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "framed-split",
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
      "type": "opening_hours",
      "variant": "compact-hours",
      "appearance": {}
    },
    {
      "type": "cta",
      "variant": "solid-split",
      "appearance": {
        "background": "#242c32",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "industrial-nav",
      "appearance": {
        "background": "#242c32",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

import type { Preset } from '../model';

/** Presentation only; owner text, media and business facts remain shared. */
export const HOME_SERVICES: Preset = {
  "id": "home-services-v2",
  "name": "Home Services",
  "tokens": {
    "background": "#faf9f5",
    "foreground": "#183330",
    "accent": "#ad411f",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "800",
    "border": "#cbd5cd",
    "radius": "0px",
    "maxWidth": "1280px",
    "sectionSpace": "clamp(40px, 6vw, 78px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "trade-nav",
      "appearance": {}
    },
    {
      "type": "hero",
      "variant": "service-dispatch",
      "appearance": {
        "background": "#183330",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "services",
      "variant": "trade-grid",
      "appearance": {}
    },
    {
      "type": "contact",
      "variant": "service-location",
      "appearance": {
        "background": "#e9eee6"
      }
    },
    {
      "type": "highlights",
      "variant": "trade-trust",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "split",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "project-grid",
      "appearance": {}
    },
    {
      "type": "opening_hours",
      "variant": "compact-hours",
      "appearance": {
        "background": "#e9eee6"
      }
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
        "background": "#183330",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "trade-nav",
      "appearance": {
        "background": "#183330",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

import type { Preset } from '../model';

/** Presentation only; business facts and translations remain shared. */
export const HOTEL_GUESTHOUSE: Preset = {
  "id": "hotel-guesthouse-v2",
  "name": "Hotel / Guesthouse",
  "tokens": {
    "background": "#f6f4ed",
    "foreground": "#33463d",
    "accent": "#756443",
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
      "variant": "destination-stay",
      "appearance": {
        "background": "#273c35",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "services",
      "variant": "stay-offers",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "split",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "stay-gallery",
      "appearance": {}
    },
    {
      "type": "highlights",
      "variant": "value-columns",
      "appearance": {}
    },
    {
      "type": "contact",
      "variant": "office-split",
      "appearance": {}
    },
    {
      "type": "opening_hours",
      "variant": "compact-hours",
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

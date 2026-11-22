import type { Preset } from '../model';

/** Presentation only; all business content remains shared. */
export const TAKEAWAY_STREET_FOOD: Preset = {
  "id": "takeaway-street-food-v2",
  "name": "Takeaway / Street Food",
  "tokens": {
    "background": "#fff7df",
    "foreground": "#27251e",
    "accent": "#a93321",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "900",
    "border": "#d6c9b6",
    "radius": "0px",
    "maxWidth": "1320px",
    "sectionSpace": "clamp(36px,5vw,64px)"
  },
  "sections": [
    {
      "type": "header",
      "variant": "compact",
      "appearance": {}
    },
    {
      "type": "hero",
      "variant": "street-counter",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "food-tiles",
      "appearance": {}
    },
    {
      "type": "gallery",
      "variant": "food-strip",
      "appearance": {}
    },
    {
      "type": "highlights",
      "variant": "compact-band",
      "appearance": {}
    },
    {
      "type": "about",
      "variant": "split",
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
        "background": "#27251e",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    },
    {
      "type": "footer",
      "variant": "light-columns",
      "appearance": {
        "background": "#27251e",
        "foreground": "#ffffff",
        "overlay": 0.65
      }
    }
  ]
};

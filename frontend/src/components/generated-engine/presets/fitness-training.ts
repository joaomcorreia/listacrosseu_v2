import type { Preset } from '../model';

/** Presentation only; business facts and translations remain shared. */
export const FITNESS_TRAINING: Preset = {
  "id": "fitness-training-v2",
  "name": "Fitness / Personal Training",
  "tokens": {
    "background": "#f4f5ef",
    "foreground": "#273e39",
    "accent": "#526c38",
    "headingFont": "Arial, Helvetica, sans-serif",
    "bodyFont": "Arial, Helvetica, sans-serif",
    "headingWeight": "750",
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
      "variant": "active-studio",
      "appearance": {}
    },
    {
      "type": "services",
      "variant": "class-panels",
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
      "variant": "training-gallery",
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

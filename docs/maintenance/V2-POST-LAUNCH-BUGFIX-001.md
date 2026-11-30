# V2 post-launch bugfix 001 — MicroSite overflow and opening-hours locale

**Status:** Prepared locally; not deployed.

## Observed issue

The Climate King BV Shop MicroSite could overflow horizontally on its Hours route. Its public listing data contains a 335-character `section_2_title` and an 885-character `section_3_title`. The shared renderer used those customer content headings as main navigation labels, where the links were forced not to wrap. The selected-language UI label for the Hours link was already correct.

The listing also has five opening-hours rows with English weekday names and 12-hour AM/PM time values. The Hours renderer displayed those values without localization.

## Correction

- Use the localized UI strings for navigation labels while retaining custom section headings in their content sections.
- Constrain the horizontally scrollable navigation track to its parent width.
- Stack shared section content vertically and preserve minimum-width constraints.
- Wrap long opening-hours values without clipping or changing their stored content.
- Localize recognized weekdays and AM/PM times using the selected language for English, Portuguese, Dutch, French, German, and Spanish. Keep unrecognized custom values unchanged.

No listing data, translation architecture, or privacy behavior was changed.

## Verification

- Full frontend test suite: 155 passed, 0 failed.
- TypeScript: passed.
- ESLint on touched files: 0 errors; existing `<img>` warnings remain.
- Local responsive browser check with the actual shared renderer and Tailwind CSS: passed at 1440px desktop, 768px tablet, and 390px mobile widths, including long unbroken text and long custom headings.

The patch is based on deployed fix5 commit `a1b28a24824cc54f709fc508b871a504d39f2ad3`. This record and the correction are for the consolidated maintenance release; production was not modified.

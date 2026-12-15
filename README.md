# Health Coach

A private nutrition log and coach for one person. Installs to a phone's home screen.

This repository holds code only. Everything personal (food, weight, workouts, profile) lives in the owner's own Firebase project, and the rules in `firestore.rules` let only the first account that signed in read or write it.

| Tab | What it does |
| --- | --- |
| **Today** | Calories and macros left, meals, supplements, vitamins, workouts, and the "That was my last meal" button |
| **+** | Add food by voice, photo, barcode, search or typing |
| **Foods** | Saved foods, pre-built meals and supplements |
| **Trends** | Weight trend, calorie and protein history, Hevy workouts, fitness assessments, calorie adjustments |
| **Coach** | Evening advice, weekly patterns and questions |

## How it works

- **Targets**: Katch-McArdle when body fat is known, otherwise Mifflin-St Jeor. They're refined from the weigh-in trend in steps of at most 150 calories and never go below 1,500 (men) or 1,200 (women).
- **Food data**: your foods first, then USDA Standard Reference (bundled, works offline), then Open Food Facts for packaged foods. AI estimates are used only when nothing matches, and are labelled.
- **Counting by the piece**: "1 large banana" uses USDA's measured weights. Where USDA gives one size only, small and large are 0.75 and 1.3 times it. A few common items use typical weights, listed in `scripts/build_foods.py`. You can also set your own weight for one.
- **Vitamins**: nutrients missing from a label count as unknown, never zero.
- **Coaching**: the rules are in `src/lib/coach.js`, and patterns that link food, sleep, steps, training, weight and assessments are in `src/lib/links.js`. A pattern needs at least four days on each side and a gap bigger than normal swings. AI rewords the advice, may add one idea, and a rewrite with new figures is thrown away. Medicines are never sent.
- **Hevy**: automatic with a Hevy Pro API key, or from Hevy's workout export or a screenshot.

## Setup notes

- Firebase: Google sign-in, Firestore (Montréal), AI Logic with the Gemini Developer API, App Check with reCAPTCHA Enterprise. Public identifiers are in `src/config.js`.
- `firestore.rules` is published by hand in the Firebase console. Pushing code doesn't change the rules.
- Every push to `main` runs the tests and publishes to GitHub Pages.

## Development

```bash
npm install
npm run dev            # needs localhost in Firebase's authorized domains
npm test               # calculations, coaching, food lookup, Hevy import
npm run test:screens   # walks the app at phone size, with AI and network faked
```

Food data: USDA National Nutrient Database for Standard Reference, Release 28 (public domain). Packaged foods: [Open Food Facts](https://openfoodfacts.org), Open Database Licence.

## Samsung Health

Web apps can't read Samsung Health. The HC Webhook Android app reads it through Health Connect and posts to `inbox/<48 hex key>` in the Realtime Database every 3 hours. Health Coach imports the messages into `users/{uid}/phone/{date}` when it opens, then deletes them.

- Rules are in `database.rules.json` (publish them in the Firebase console, Realtime Database, Rules). Anyone holding the key can add a message. Only the paired account can read or delete.
- `src/lib/samsung.js` decides what counts. Hevy wins: overlapping sessions, and weight training on a Hevy day, are left out.

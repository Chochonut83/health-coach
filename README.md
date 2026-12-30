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
npm run test:screens   # walks the phone app and the desktop dashboard, with AI and network faked
npm run test:desktop   # only the dashboard, at eight monitor sizes
```

Food data: USDA National Nutrient Database for Standard Reference, Release 28 (public domain). Packaged foods: [Open Food Facts](https://openfoodfacts.org), Open Database Licence.

## Samsung Health

Web apps can't read Samsung Health. The HC Webhook Android app reads it through Health Connect and posts to `inbox/<48 hex key>` in the Realtime Database every 15 minutes, the shortest Android allows. Health Coach imports the messages into `users/{uid}/phone/{date}` when it opens and every minute while it's on screen, then deletes them.

- Rules are in `database.rules.json` (publish them in the Firebase console, Realtime Database, Rules). Anyone holding the key can add a message. Only the paired account can read or delete.
- `src/lib/samsung.js` decides what counts. Hevy wins: overlapping sessions, and weight training on a Hevy day, are left out.

## Home screen

The phone app opens on Home (`src/components/Home.jsx`): food, sleep, steps, the latest workout, weight, supplements, vitamins, calendar and tasks in one view, over the same mountain and weather as the desktop dashboard. Each panel opens the screen its number comes from. It returns to Home when the app is opened again after 30 minutes. Pictures are in `public/home/`. `npm run test:home` checks it at seven screen sizes.

## Desktop dashboard

`/desktop/` is a second page for PCs: today's food, last night's sleep, steps, the latest workout with PRs, weather and calendar over a mountain scene. It reads the same data as the phone app and can be installed as its own window.

- **Several monitors**: a wallpaper app can show a copy on each screen, all in one browser. `src/desktop/share.js` lets one copy do the listening, syncing and saving and pass everything to the rest, so they don't use up the six connections a browser allows per server on some networks. `npm run test:monitors` checks it with five.
- **PRs**: a lift that beats every earlier day's best estimated strength (weight and reps together). The app keeps 120 days, so the dashboard reads the whole Hevy history every 90 days and saves only the best of each exercise, in `users/{uid}/private/records`.
- **Calendar**: a Google Apps Script in the owner's account (`calendarScript` in `src/lib/desk.js`) posts last month, this month and the next two to `inbox/<48 hex key>`, the same kind of drop box Samsung Health uses. The dashboard moves them to `users/{uid}/private/agenda` and empties the box. No rule changes are needed.
- **Tasks**: a separate list typed on the dashboard, in `users/{uid}/private/tasks`. Finished ones stay, crossed out, until deleted. A calendar entry titled `Task: ...` joins the list on its day, so an assistant that can write to the calendar can add tasks. The calendar panel only shows what Google has.
- **Wallpaper**: Google sign-in doesn't run inside wallpaper apps, so Settings can give the owner's account a random 48-character password and a link that carries it after the `#`, which browsers never send to a server. It needs Email/Password turned on in Firebase. The link opens everything, so treat it like a password. Turning it off changes the password.
- **Weather**: Open-Meteo, no key. Only the chosen city's coordinates are sent, rounded to two decimals. It picks the scene (`sunny`, `cloudy`, `rain`, `snow` or `night`, each a picture and a cut-out peak in `public/desktop/`), and `Falling.jsx` draws the rain or snow.
- **Images** in `public/desktop/` were rendered for this app. The shoe is adapted from the Materials Variants Shoe model by Shopify, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and the avocado from a CC0 model, both in the Khronos glTF sample assets. The moon uses a map from the three.js examples.

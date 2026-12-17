# Dial C

**[Open Dial C](https://bartorux.github.io/dial-c/)**

![Dial C in Chrome](img/cover.jpg)

[Po polsku](README.pl.md)

The name is a reminder: for a recipe to work, the film simulation dial must point to **C**.

Film looks for your photos, recipes read from a screenshot, and one-click loading into a Fujifilm camera over USB.
Everything runs in your browser. Photos and recipes are never uploaded. The interface is in English and Polish.

## Run it

Open `index.html` in Chrome or Edge. Opened this way, screenshot reading downloads its OCR library from the internet.

## Host it on GitHub Pages

1. Create a public repository with a `main` branch and add everything in this folder, including the hidden `.github` folder.
2. Settings, Pages, Source: **GitHub Actions**.
3. If nothing starts, open the Actions tab and run "Site and news" by hand.
4. The page appears at `https://YOUR-LOGIN.github.io/REPO-NAME/`.
5. On an iPhone, open it in Safari and choose Share, Add to Home Screen.

Raise the version number at the top of `sw.js` with every release so phones fetch the new files.

## What works where

| Feature | Chrome on a computer | iPhone |
|---|---|---|
| Looks on photos, saving | yes | yes, not tested on a phone yet |
| Live camera | yes | yes, not tested on a phone yet |
| Recipe from a screenshot | yes | yes, not tested on a phone yet |
| Loading into the camera | yes | no, Safari has no USB access |

## Fujifilm cameras

Connection mode in the camera: **USB RAW CONV./BACKUP RESTORE**.

- **This app has not been tested on a real camera yet, only on a simulated one.** The protocol is unofficial. Use it at your own risk.
- Writing is enabled for X100VI, X-E5, X-S20, X-M5, X-T30 III, X-T50, X-T5, X-H2, X-H2S, GFX100 II, GFX100S II and GFX100RF. Other models are read-only.
- Every write starts with a backup of all slots (a JSON file). Afterwards the app reads the settings back and compares them. If something fails, it tries to restore the slot.
- X-T30 III, X-T50, X-E5 and X-M5: the C slots work with the film simulation dial set to C. FS1–FS3 must be entered by hand, the "FS cheat sheet" button lists the values.
- Windows needs the WinUSB driver for the camera, and macOS may hold the connection. Steps are in the app.
- Start with a slot you do not need.

## RAW files

- Open a `.RAF` file like any photo. It is developed in the browser with [LibRaw](https://www.libraw.org), nothing is uploaded.
- White balance and exposure work on the RAW data, and DR200/DR400 use the highlight range stored in the file. The film look itself is an approximation, not Fujifilm's own processing.
- Computers get full resolution, phones half (about 6.5 MP from a 26 MP file). Lens corrections stored in the file are not applied.
- Tested with generated files only, not yet with real ones. If a file cannot be developed, the app shows the JPG stored inside it.
- Decoder sources and build script: `tools/raw/`.

## New recipes list

Once a day GitHub reads the RSS feed of Fuji X Weekly and stores titles, dates and links only (`tools/nowosci.mjs`). Settings and photos stay with their author.

## Files

- `js/recipe.js`: built-in looks and the recipe text parser
- `js/engine.js`: how each film looks (the `LOOK` table)
- `js/camera-usb.js`: camera communication and the test camera
- `js/i18n.js`: English texts
- `js/app.js`: interface
- `style.css`: styling, all colors are at the top

Third-party licenses are in `LICENCJE.txt`. Camera communication builds on the MIT-licensed FilmKit and FujiKit projects.

An independent project, not affiliated with FUJIFILM Corporation. Film simulation names are trademarks of their owners and are used here only to describe camera settings.

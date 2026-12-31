# Branding

Everything that identifies an institution is in **one folder**, `brands/<id>/`. The code in `src/` has no institution names
and no brand colours: it reads them from the active brand.

This repository has only the **Mifos** brand. The brand of any other institution lives in **its own private repository**,
cloned into `brands/<id>/`. Git ignores those folders.

```
brands/<id>/
  brand.ts             names, logos, account rules, app id
  _brand.scss          colours and font
  assets/              served at /assets/brand/
    logos/  icons/  cards/  headers/  backgrounds/  legal/
  resources/           icon and splash screen for Android and iOS
  env/                 templates for the server settings
```

## Commands

```bash
npm run brand:use -- <id>                   # make a brand active
npm run env:init -- --force                 # use its server settings (keeps a backup of the current ones)
npm run brand:new -- <id> --name "Name"     # create a complete brand from Mifos
npm run check:brand                         # check the brands and the code
```

`brand:use` changes no file that git tracks. It points `brands/.active` to the brand, and `tsconfig.json`, `angular.json`,
Gradle, Xcode and Capacitor read it from there. `npm install` makes Mifos active the first time.

## Create a brand

1. `npm run brand:new -- <id> --name "Name"`. The app can be built with it right away.
2. Keep it in a private repository: `cd brands/<id> && git init -b main`.
3. In `brand.ts`, replace what says `PENDIENTE` (pending): legal name, website, account rules and app id.
4. Set the colours and the font in `_brand.scss`.
5. Replace the pictures in `assets/` and `resources/`. Keep the file names.
6. Add the legal texts that the institution provides.
7. Set the server in the three templates of `env/`. No real keys there.
8. `npm run brand:use -- <id>`, `npm run env:init -- --force`, `npm run verify`, and test on a phone.

To use a brand that already exists, clone it into `brands/<id>/` and do step 8.

## `brand.ts`

`src/app/core/brand/brand-config.ts` explains every field. These need care:

| Field | Why |
|---|---|
| `native.appId` | Id of the app on Android and iOS. It cannot change after the app is on Google Play or the App Store. On iOS, `_` becomes `-` |
| `institution.speiClabePrefix` | A CLABE with this prefix is an internal transfer, not SPEI |
| `institution.accountNumberLengths` | Lengths of the institution's own account numbers |
| `colors.statusBar` | Must be dark: the icons over it are light |
| `native.splashBackgroundDark` | Optional, together with `resources/icon/icon-foreground-dark.png` |
| `legalNote` | Optional line under the copyright in "About us" |

## `_brand.scss`

```scss
@forward 'tokens' with (
  $primary: #1f5aa6,
  $accent: #e09f3e,
);
```

`src/theme/_tokens.scss` lists the tokens, what they are for, and how the rest is derived from the main ones. A misspelt
token fails the build.

## Pictures

| File | Size and notes |
|---|---|
| `logos/logo-horizontal-on-dark.png` | 128 px high, transparent, light text, no empty space on the right |
| `logos/logo-on-light.png` | 1000×818, transparent, dark text |
| `icons/app-icon.png`, `icons/favicon.png` | 192×192 and 64×64 |
| `cards/card-savings.png` | 1756×1136. The app prints the number and the balance to the right of the chip |
| `cards/card-loan.png` | 1756×1136, no chip. The app prints over the left two thirds |
| `headers/hero-texture.svg` | Light lines only, no background |
| `headers/hero-pattern.svg`, `backgrounds/footer.jpeg` | For the older screens |
| `backgrounds/login.jpg` | Optional photo for the sign-in screen, about 1600 px wide, under 300 KB |
| `resources/icon/*.png` | 1024×1024. The symbol goes in the central 66 % |
| `resources/splash/*.png` | 2732×2732. Needed by `@capacitor/assets` |

## Legal texts

`assets/legal/privacy.html` and `terms.html` are plain HTML, in Spanish. With `privacy.en.html` and `terms.en.html` the app
shows the English ones when it is in English. Without them it shows the Spanish ones.

- **Privacy notice:** one `<section id="…">` for each part, starting with its `<h2>`. The app adds the numbers and the
  contents list. A section with `class="unnumbered"` has no number.
- **Terms:** one `<ol>`. Each `<li>` is a clause.
- The app removes scripts, styles and events.
- **The institution provides these texts.** Never copy them from another one. Without the terms nobody can register.

## Rules for the code

`npm run check:brand` checks them.

1. **Colours.** In SCSS, `@use 'brand' as brand;` and `brand.$primary`. In templates and TypeScript, `var(--brand-primary)`.
   Only pure greys, white and black can be written directly.
2. **Names.** `BRAND` in the code, and `{{institution}}` or `{{institutionShort}}` in the translations.
3. **Pictures** of a brand only from `/assets/brand/`.
4. **Own accounts** only with `isOwnInstitutionClabe()` and `isOwnInstitutionAccountNumber()`.
5. **Other institutions.** No file of this repository names an institution that has its own private brand.

Signing keys and Google Play keys never go in any repository.

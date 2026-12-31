# Architecture

## Stack

- **Ionic 9** and **Angular 22**, with NgModules loaded on demand. `IonicModule` comes from `@ionic/angular/lazy`.
- **TypeScript 6** and **RxJS 7**.
- **Capacitor 8**, for Android and iOS ([`ios.md`](ios.md)). Cordova is not used.
- **Server:** Apache Fineract with the Mifos Self-Service Plugin. SPEI receipts, CoDi and some codes depend on other
  services of the gateway, which are not part of the plugin.

## Where things are

```
brands/<id>/                          one folder per institution (branding.md)
src/theme/_tokens.scss                the design tokens a brand can set
src/app/
  core/brand/                         BrandConfig, BRAND, rules of the institution's own accounts
  core/legal/                         terms and privacy notice of the active brand
  core/guards/                        who can open each page
  globals/endpoints.ts                the only place with server addresses
  globals/http-context.ts             silentRequest(): requests that show no error alert
  services/interceptors/              tenant, Authorization, expired sessions, timeouts, connection
  services/user/                      sign-in, refresh, sign-out, inactivity
  services/session/                   Android back button, background, restored session
  services/secure-store/              encrypted storage
  services/transaction-pin/           transaction PIN and authorization of operations
  services/dynamic-key/               dynamic key (TOTP)
  services/kyc/                       ID capture, text reading, liveness and face match, all on the phone
  services/registration/              registration of people, companies and existing clients
  pages/                              the screens
```

- **Settings.** `setenv.ts` writes `src/environments/` from the files in `env/`. Git ignores both.
- **Import aliases.** `@env`, `@globals`, `@services`, `@pages`, `@components`, `@core`, and `@brand` for the active brand.

## Rules of the code

1. **Change detection.** The app runs without zone.js. After any asynchronous result that changes the screen (a promise, a
   Capacitor callback, a timer, a closed modal), call `this.cdr.markForCheck()`.
2. **Server addresses** are only in `globals/endpoints.ts`, and answers have an interface in `globals/interfaces/`.
3. **Errors.** Turn `userMessageGlobalisationCode` into a text of the app. Never show the raw answer of the server.
4. **Authorization.** Routes under `/self/` carry `Authorization: Basic <token>`. Public routes carry none, even if there
   is a saved token.
5. **Storage.** Sensitive data goes only in `SecureStoreService`, and every new key goes in `SENSITIVE_KEYS`, which
   sign-out erases. Ionic Storage is for preferences. In the browser the secure store is only in memory.
6. **Texts** go through `ngx-translate`. `HelpersService` receives the key, not the text.
7. **Logs.** No session data, PIN, codes, QR contents or server errors in the console.
8. **Alerts.** Use `HelpersService`: `showErrorMessage`, `showSuccessMessage`, `showActionAlert`, `showAlert` and
   `askInAlert`. No `alert()`, `confirm()` or injected HTML.
9. **Server APIs.** Only the self-service API. Never the API for the staff of the institution.

## Behaviour to keep

- **Money operations** go from review to authorization to sending. A second tap does nothing, and nothing is sent again
  automatically.
- **Account numbers** are masked: `•••• 1234`.
- **Loading, empty and error states** are part of the screen, with a button to try again. They are not alerts.
- **Transaction authorization** sends exactly the values that the person authorized.
- **Dynamic key.** Ask for codes with `TransactionAuthorizationFlowService.requestOtpToken`. It uses the key of this phone
  if there is one. The key stays after sign-out, on purpose.
- **Pending identification.** The pictures of a registration that is not active yet are kept encrypted on the phone for up
  to 7 days, and only the person who took them can open them. Their key is not in `SENSITIVE_KEYS`, on purpose: it has to
  survive sign-out.
- **Large text.** Android multiplies every font size. `--text-zoom` has that factor, for the few places where a text must
  fit in a fixed space. Test on a phone with large text: the browser does not show it.
- **Android bars.** White strips cover the area of the Android buttons, and the colour of the brand covers the clock. The
  status bar icons are light, so `colors.statusBar` of a brand must be dark.

## Licence header

Every source file starts with the MPL 2.0 header, after `#!`, `<?xml …?>` or `<!DOCTYPE html>` if there is one. A template
that starts with text, like `{{amount}}…`, has it right after `-->`, because a line break there would show as a space.

# Contributing

## Before you open a pull request

Pull requests go to the `dev` branch.

```bash
npm run verify              # everything the pull request check runs
npm run verify -- --quick   # the same without the production build, while you work
```

`verify` runs the linter, the development and production builds, the unit tests and the checks below. It needs Chrome or
Chromium: set `CHROME_BIN` if it is not found. The messages of these scripts are in Spanish for now.

| Command | What it checks |
|---|---|
| `npm run headers:check` | Every source file has the licence header. `npm run headers:add` adds it |
| `npm run check:i18n` | The Spanish and English files have the same keys |
| `npm run check:brand` | The brand is complete, and the code has no brand colours or names |
| `npm run check:dialogs` | Alerts use the design of the app |
| `npm run check:bottom-bar` | The main screens keep the bottom bar |
| `npm run check:secrets` | The change has no keys or passwords |

**Known failures.** Some old unit tests fail and the linter has old warnings. `scripts/dev/baseline/` lists them.
`verify` fails if a change adds a new one. If you fix one, run `npm run verify -- --update-baseline` and add the file to
your pull request.

## Video evidence

This is the reference app: institutions build their own app on it, so a change must not break anything else. **Every pull
request that changes the app needs a video. Without it, the pull request is not merged.**

The video shows, on an Android phone or emulator:

1. **The change.** For a fix, also show the problem before it.
2. **That the rest still works.** Go through the main flows with the changed app: sign in, home and accounts, movements, a
   transfer, branches, and sign out. If you changed something that other screens share (a service, a component, the theme),
   show those screens too.

How to add it:

- Record the screen of the phone, or run `adb shell screenrecord /sdcard/evidence.mp4` (3 minutes at most) and
  `adb pull /sdcard/evidence.mp4`. Several short videos are fine.
- Drag the file into the description of the pull request and write in one line what each video shows.
- Use the demo users of the [README](README.md#try-the-demo) and made-up data. The video is public: no real names, IDs,
  faces, phone numbers, passwords or keys, and no notifications of your phone.

Only a change that cannot affect the app, such as documentation, needs no video. Say so in the description.

## Rules

- **Texts.** Every text that people see is a translation key, in `es.json` and in `en.json`. This includes alerts and
  errors.
- **Brand.** No brand colours or institution names in `src/`. Use the tokens and `BRAND`: see
  [`docs/branding.md`](docs/branding.md).
- **Money.** The app never sends a money request again by itself. If the answer does not arrive, it asks the person to
  check their movements first.
- **Personal data.** Never in logs, tests, screenshots or issues. Use made-up data: phone numbers like `5500000000` and
  addresses at `example.org`.
- **Keys and passwords.** Never in the repository. Real settings live in `env/*.env`, which git ignores.
- **Licence.** Do not copy code or pictures without checking their licence. Files of other authors go in
  `scripts/license/exceptions.json` and in `THIRD-PARTY-NOTICES.md`.
- **Phone.** Test on an Android phone any change that people can see or use, and say in the pull request what you tested.
  Add the [video](#video-evidence).

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), with the Jira ticket if there is one:
`MX-123: fix(transfers): keep the amount after an error`.

## Security problems

Do not open a public issue. Write to the Mifos Initiative: <https://mifos.org>.

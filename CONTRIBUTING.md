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

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), with the Jira ticket if there is one:
`MX-123: fix(transfers): keep the amount after an error`.

## Security problems

Do not open a public issue. Write to the Mifos Initiative: <https://mifos.org>.

# Mifos Mobile Banking

A mobile banking app for the customers of financial institutions that run [Mifos X](https://mifos.org/mifos-x/).
It is built with Ionic, Angular and Capacitor, and talks to Mifos X through the
[Mifos Self-Service Plugin](https://github.com/openMF/selfservice-plugin).

Each institution can use the app with its own name, colours, images and legal texts, without changing the code. This
repository brings one brand, the **Mifos demo**.

## Try the demo

1. On an Android phone (Android 7 or later), open the
   [latest release](https://github.com/openMF/mobile-banking/releases/latest) and download the `.apk` file.
2. Open the file. The first time, Android asks you to allow apps from your browser.
3. Open **Mifos Mobile Banking** and sign in with one of the demo users:

   | Username | Password |
   |---|---|
   | `5500000001`, `5500000002`, `5500000003`, `5500000004` or `5500000005` | `MifosDemo#2027` |

Each one has two savings accounts, a loan and movements, and can send money to the others. Everybody shares these users: if
the app signs you out, somebody else has just signed in with the same one, so try another number. Their password cannot be
changed.

> [!WARNING]
> **This is a demo, not a bank.** The app connects to a shared test server of the Mifos community. The money is not real,
> and other people can see or delete what you enter. Do not use your real name, phone number or password, and do not
> photograph a real ID or your face.

The demo is not on Google Play. How it is published: [`docs/releasing.md`](docs/releasing.md).

## Features

| Area | What the app does |
|---|---|
| Accounts | Savings and loans, movements, payment schedule, search |
| Transfers | Between own accounts, to beneficiaries of the same institution, and to other banks (SPEI, Mexico) where the server supports it |
| Beneficiaries | Add, edit and remove, with a transfer limit for each one |
| Registration | People, companies and existing clients; ID or passport capture, on-device text reading, liveness check and face match |
| Security | Transaction PIN, dynamic key (TOTP), encrypted storage on the phone, sign-out after 5 minutes without activity |
| Settings | Password, limits, language, activity history |
| Help | Questions, branches on a map, messages to the institution, chat |
| Languages | Spanish and English |

**Not finished yet:** the CoDi pages (QR payments) and the "Postponed" page show sample data and wait for a server
endpoint. The iPhone app runs in the simulator, but it has not been tested on a real iPhone.

Some features depend on what the server offers. If the server does not have one, the app says so.

## Requirements

- Node.js 22 or later
- For Android: the Android SDK (`ANDROID_HOME`), JDK 21, and a phone or an emulator
- For iOS: a Mac with Xcode 26 or later. Without a Mac, GitHub can build it

## Run it in the browser

```bash
git clone https://github.com/openMF/mobile-banking.git
cd mobile-banking
npm ci --legacy-peer-deps
npm run env:init
npm run serve
```

Then open <http://localhost:4200>. The camera, the encrypted storage and other phone features need a real device.

- `--legacy-peer-deps` is needed because the barcode scanner plugin still declares an older version of Capacitor.
- `env:init` creates `env/.env` and the other settings files from the templates of the brand. Git ignores them.

## Run it on Android

```bash
npm run android:list                              # connected phones and emulators
npm run android:deploy -- --target <device-id>    # build, install and open
npm run android:live -- --target <device-id>      # live reload, with the console in the terminal
```

## Run it on iOS

```bash
npm run ios:build      # builds the app for the iPhone simulator (needs a Mac)
```

Without a Mac, GitHub builds it and records it in a simulator: see [`docs/ios.md`](docs/ios.md).

## Server settings

The gateway URL and the tenant are settings of each brand. For the Mifos demo they are in
[`brands/mifos/env/.env.example`](brands/mifos/env/.env.example):

| Setting | Value |
|---|---|
| `BASE_URL` | `https://apis.mifos.community` |
| `API_PREFIX` | `/1.0/online` |
| `TENANT_ID` | `mifos-bank-1` |

To use your own server, run `npm run env:init` and change them in `env/.env`. Change `baseUrl` and `baseUrlapis` there too:
they are `BASE_URL` + `API_PREFIX`, and the app reads them. See [`env/README.md`](env/README.md).

## Use your own brand

`npm run brand:new -- <id> --name "Name"` creates a complete brand to start from. See
[`docs/branding.md`](docs/branding.md).

## Project structure

| Folder | What it holds |
|---|---|
| `src/app/pages` | The screens |
| `src/app/components` | Parts shared by the screens |
| `src/app/services` | Calls to the server and the logic of the app |
| `src/app/globals/endpoints.ts` | Every server address the app uses |
| `src/assets/i18n` | The texts in Spanish and in English |
| `src/theme` | Design tokens and the Ionic palette |
| `brands/mifos` | The Mifos brand |
| `android` | The Android project |
| `ios` | The iOS project |
| `scripts` | Brand, settings, checks, and Android and iOS commands |

More in [`docs/architecture.md`](docs/architecture.md).

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. `npm run verify` runs the same checks as
every pull request.

## License

[Mozilla Public License 2.0](LICENSE). Files from other projects keep their own licence: see
[`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md). Mifos® is a registered trademark of the Mifos Initiative.

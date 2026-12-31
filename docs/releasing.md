# Publishing a demo version

The [Releases page](https://github.com/openMF/mobile-banking/releases) has the Android demo as an APK that anyone can
install. GitHub builds it: nobody uploads files from their own computer.

## Publish

1. Raise the version in a pull request and merge it:
   - `android/app/build.gradle`: `versionName` (like `1.2.3`) and `versionCode` (one more than before; Android needs it to
     install the update)
   - `ios/app.xcconfig`: `MARKETING_VERSION`, the same as `versionName`, and `CURRENT_PROJECT_VERSION`, the same as
     `versionCode`
   - `src/app/globals/constants/app-info.ts`: `APP_VERSION`, the same as `versionName`
   - `CHANGELOG.md`
2. In GitHub, open **Actions > release > Run workflow** on `dev`. You need write access to the repository.

The workflow runs `npm run verify`, builds the APK, signs it, and creates the release and its tag. It stops if the version
is already published.

## The key

Android only installs an update if it has the same signature as the installed app. The key is in two secrets of the
repository (**Settings > Secrets and variables > Actions**):

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | The PKCS12 key file, in base64 |
| `ANDROID_KEYSTORE_PASSWORD` | Its password |

Only the job that signs can read them. Pull requests cannot. This key is only for the demo. An institution that publishes
its own app uses its own key.

SHA-256 of the certificate, to check an APK with `apksigner verify --print-certs`:

```
a84e6083fc31161c33154ddef9f0d7a872f5ed3104a8e502ad14d0e103cfe99a
```

## Build it on your computer

```bash
npm run env:init
npm run android:release      # release/<app id>-<version>-unsigned.apk
```

Android does not install an APK without a signature. `scripts/dev/android-sign.sh` signs it with any key.

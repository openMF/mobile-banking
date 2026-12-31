# iPhone app

The iOS project is in `ios/`. It uses Capacitor 8 and Swift Package Manager, and runs on iPhones with iOS 15 or later.

**Status:** it builds and runs in the iPhone simulator. It has not been tested on a real iPhone, and it is not published:
both need an Apple Developer account.

## Without a Mac

GitHub builds the app. The workflow **ios** (`.github/workflows/ios.yml`) runs on every pull request that can change the
app. It builds it on a Mac, opens it in an iPhone simulator and checks the sign-in screen.

To go through the main screens too, open **Actions > ios > Run workflow**, choose your branch and write a demo user of the
[README](../README.md#try-the-demo). It works in your fork as well.

The result is at the bottom of the page of the run. **iphone-simulator** has the screenshots and the app. If a
step fails, there is also a picture of that moment and the log of the app. GitHub does not always have a free Mac: if the run
ends before it starts, run it again.

There is no video, because recording makes the Mac of GitHub too slow. For the video of a pull request, use an Android phone
or a Mac.

## With a Mac

You need Xcode 26 or later and Node.js 22 or later.

```bash
npm ci --legacy-peer-deps
npm run env:init
npm run ios:build            # release/<app id>-<version>-simulator.app
npm run ios:tour -- start    # opens it in the simulator (needs Maestro: https://maestro.dev)
npx cap open ios             # opens the project in Xcode, after ios:build
```

## Where things are

| File | What it holds |
|---|---|
| `ios/app.xcconfig` | Version and build number. The name and the id of the app come from the active brand |
| `ios/App/App/Info.plist` | Settings of the app and the texts of the permissions, in English |
| `ios/App/App/InfoPlist.xcstrings` | The same texts in English and Spanish. Change both files |
| `ios/App/CapApp-SPM/Package.swift` | The plugins. `npx cap sync ios` writes it: do not edit it |
| `scripts/dev/ios-tour/` | The steps that the simulator follows |

The icon and the opening screen are made from the pictures of the brand, and git ignores them.

After you add, remove or update a Capacitor plugin, run `npx cap sync ios` and commit what changes in `ios/`. This command
also works on Linux and Windows. Keep `@capacitor/ios` on the same version as `@capacitor/core`.

## Differences with Android

- **No QR scanner.** Its plugin does not support Swift Package Manager. Only the CoDi pages use it, and they are not
  finished.
- **The simulator has no camera.** The photos of the ID and the face check need a real iPhone.

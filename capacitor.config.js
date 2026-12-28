/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// The app id and name belong to the active brand (npm run brand:use -- <id>). scripts/brand/sync-brand.mjs writes them to
// brands/.active.json, which git ignores, so switching the brand never changes this file.
const { existsSync } = require('fs');
const { join } = require('path');

const active = join(__dirname, 'brands', '.active.json');
if (!existsSync(active)) {
  throw new Error('No active brand. Run: npm run brand:use -- mifos');
}
const { appId, appName } = require(active);

module.exports = {
  "appId": appId,
  "appName": appName,
  "bundledWebRuntime": false,
  "npmClient": "npm",
  "webDir": "www",
  "cordova": {
    "preferences": {
      "ScrollEnabled": "false",
      "android-minSdkVersion": "19",
      "android-targetSdkVersion": "29",
      "BackupWebStorage": "none",
      "SplashMaintainAspectRatio": "true",
      "FadeSplashScreenDuration": "300",
      "SplashShowOnlyFirstTime": "false",
      "SplashScreen": "screen",
      "SplashScreenDelay": "3000",
      "WKWebViewOnly": "true"
    }
  },
  "plugins": {
    "SplashScreen": {
      "launchShowDuration": 3000,
      "launchAutoHide": true,
      "backgroundColor": "#ffffffff",
      "androidScaleType": "CENTER_CROP",
      "showSpinner": false,
      "androidSpinnerStyle": "large",
      "iosSpinnerStyle": "small",
      "spinnerColor": "#999999",
      "splashFullScreen": true,
      "splashImmersive": true,
      "layoutName": "launch_screen",
      "useDialog": false
    }
  },
  "webview": {
    "scrollEnabled": false
  },
  "backgroundColor": "#ffffffff",
  "assets": {
    "icons": [
      {
        "platform": "android",
        "res": "mipmap",
        "background": "#ffffffff",
        "foreground": "resources/icon.png",
        "name": "ic_launcher"
      }
    ],
    "splashes": [
      {
        "platform": "android",
        "res": "drawable",
        "background": "#ffffffff",
        "foreground": "resources/splash.png",
        "name": "splash",
        "imageDensityFolderName": "drawable",
        "isRelativePath": false
      }
    ]
  }
};

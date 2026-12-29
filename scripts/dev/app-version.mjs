#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Prints the version of the app. It is written in two places: versionName in android/app/build.gradle (Android) and
// APP_VERSION in src/app/globals/constants/app-info.ts (the screens). Fails if they are different.
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

const read = (file, pattern) => {
  const found = readFileSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)), 'utf8').match(pattern);
  if (!found) {
    console.error(`No version found in ${file}`);
    process.exit(1);
  }
  return found[1];
};
const android = read('android/app/build.gradle', /versionName\s+"([^"]+)"/);
const screens = read('src/app/globals/constants/app-info.ts', /APP_VERSION = '([^']+)'/);
if (android !== screens) {
  console.error(`Two versions: ${android} in android/app/build.gradle and ${screens} in app-info.ts. Make them equal.`);
  process.exit(1);
}
if (!/^\d+\.\d+\.\d+$/.test(android)) {
  console.error(`The version must look like 1.2.3, not ${android}`);
  process.exit(1);
}
console.log(android);

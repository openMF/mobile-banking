/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

const { execFileSync } = require('child_process');
const fs = require('fs/promises');
const { argv } = require('yargs');
const dotenv = require('dotenv');

(async () => {
  // Every build and serve command starts here: the active brand's generated files must exist and be up to date.
  execFileSync(process.execPath, ['scripts/brand/sync-brand.mjs'], { stdio: 'inherit' });

  const environment = argv.env;
  const envPath = `env/${ environment ? '.' + environment : '' }.env`;
  const targetPath = `src/environments/environment${ environment ? '.prod' : '' }.ts`;

  const envConfig = dotenv.parse(await fs.readFile(envPath));

  let vars = '';
  const keys = Object.keys(envConfig);
  keys.forEach((key, index) => {
    const value = envConfig[key];
    const isBooleanOrNumber =
      String(value).toUpperCase() === 'TRUE' ||
      String(value).toUpperCase() === 'FALSE' ||
      (value !== '' && !isNaN(Number(value)));
    vars += `${key}: ${isBooleanOrNumber ? value : `"${value}"`}`;
    if (index < keys.length - 1) {
      vars += ',\n\t';
    }
  });

  const environmentFileContent = `
export const environment = {
    ${vars}
};
`;

  await fs.writeFile(targetPath, environmentFileContent);
  console.log(`Wrote variables of ${envPath} to ${targetPath}`);
})().catch((err) => {
  // The brand script already explained its own error.
  if (err.status === undefined) {
    console.log(err);
  }
  process.exit(1);
});

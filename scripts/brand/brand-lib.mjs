/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Shared helpers for the brand scripts (use-brand, new-brand, check-brand, sync-brand, brand-info).
// A brand is a folder brands/<id>/ with brand.ts, _brand.scss, assets/, resources/ and env/ (docs/branding.md).
// Only the Mifos brand is part of this repository; the others are cloned into brands/<id>/, which git ignores.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const BRANDS_DIR = join(ROOT, 'brands');

/** Brand of this repository, active until another one is chosen. */
export const DEFAULT_BRAND = 'mifos';

/**
 * The active brand is a link: brands/.active → brands/<id>. tsconfig.json and angular.json always point to the link,
 * Android and Capacitor read brands/.active.json and Xcode reads brands/.active.xcconfig, so switching the brand changes no
 * file tracked by git.
 */
const ACTIVE_LINK = join(BRANDS_DIR, '.active');
const ACTIVE_JSON = join(BRANDS_DIR, '.active.json');
const ACTIVE_XCCONFIG = join(BRANDS_DIR, '.active.xcconfig');

/**
 * Files every brand must have (relative to brands/<id>/). Layout:
 *   assets/logos  assets/icons  assets/cards  assets/headers  assets/backgrounds   → served at /assets/brand/
 *   resources/icon  resources/splash                                              → Android and iOS (@capacitor/assets)
 */
export const REQUIRED_FILES = [
  'brand.ts',
  '_brand.scss',
  'assets/logos/logo-horizontal-on-dark.png',
  'assets/logos/logo-on-light.png',
  'assets/icons/app-icon.png',
  'assets/icons/favicon.png',
  'assets/cards/card-savings.png',
  'assets/cards/card-loan.png',
  'assets/headers/hero-pattern.svg',
  'assets/headers/hero-texture.svg',
  'assets/backgrounds/footer.jpeg',
  'resources/icon/icon-only.png',
  'resources/icon/icon-foreground.png',
  'resources/icon/icon-background.png',
  'resources/splash/splash.png',
  'resources/splash/splash-dark.png',
];

/** Native images, staged flat for @capacitor/assets by android-resources.sh and ios-resources.sh. */
export const NATIVE_RESOURCES = REQUIRED_FILES.filter((f) => f.startsWith('resources/'));

/** Files of the old flat layout (assets/*.png, resources/*.png): reported with the folder they belong in. */
const LEGACY_FLAT = /^(assets|resources)\/[^/]+\.(png|svg|jpe?g)$/;

export const ID_RE = /^[a-z][a-z0-9-]{1,30}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function listBrands() {
  if (!existsSync(BRANDS_DIR)) return [];
  return readdirSync(BRANDS_DIR).filter((d) => ID_RE.test(d) && statSync(join(BRANDS_DIR, d)).isDirectory());
}

const activeLinkStat = () => lstatSync(ACTIVE_LINK, { throwIfNoEntry: false });

/** Optional: symbol of the opening screen in dark mode. It goes together with `native.splashBackgroundDark`. */
const DARK_SYMBOL = 'resources/icon/icon-foreground-dark.png';

/** Active brand = the folder that brands/.active links to; null when none has been chosen yet. */
export function activeBrandId() {
  const stat = activeLinkStat();
  if (!stat) return null;
  if (!stat.isSymbolicLink()) throw new Error('brands/.active debe ser un enlace: bórralo y corre npm run brand:use -- <id>');
  return basename(readlinkSync(ACTIVE_LINK).replace(/[\\/]+$/, ''));
}

const writeIfChanged = (file, text) => {
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
};

/**
 * Name and id of the app for Xcode (ios/app.xcconfig includes it). An iOS id cannot have "_", which Android allows, and "//"
 * starts a comment in these files.
 */
export const xcconfigOf = ({ appId, appName }) =>
  `BRAND_APP_ID = ${appId.replaceAll('_', '-')}\nBRAND_APP_NAME = ${appName.replaceAll('//', '/$()/')}\n`;

/** Points brands/.active to brands/<id> and writes the identity of the app for Gradle, Capacitor and Xcode. */
export function activateBrand(id) {
  if (!existsSync(join(BRANDS_DIR, id, 'brand.ts'))) throw new Error(missingBrand(id));
  const brand = loadBrand(id);
  if (activeBrandId() !== id) {
    if (activeLinkStat()) unlinkSync(ACTIVE_LINK);
    // Windows: a junction needs no administrator rights, but it does need an absolute path.
    if (process.platform === 'win32') symlinkSync(join(BRANDS_DIR, id), ACTIVE_LINK, 'junction');
    else symlinkSync(id, ACTIVE_LINK, 'dir');
  }
  const { appId, appName, splashBackground, splashBackgroundDark = splashBackground } = brand.native;
  writeIfChanged(ACTIVE_JSON, JSON.stringify({ id, appId, appName, splashBackground, splashBackgroundDark }, null, 2) + '\n');
  writeIfChanged(ACTIVE_XCCONFIG, xcconfigOf(brand.native));
  return brand;
}

/** Keeps the generated files in step with the active brand; the first time it activates the default one. */
export function syncActiveBrand() {
  const id = activeBrandId() || DEFAULT_BRAND;
  activateBrand(id);
  return id;
}

function missingBrand(id) {
  return `no existe brands/${id}/. Clona ahí el repositorio de la marca, o usa la marca de este repositorio: npm run brand:use -- ${DEFAULT_BRAND}`;
}

/** Reads brands/<id>/brand.ts by transpiling it (its only import is a type). */
export function loadBrand(id) {
  const file = join(BRANDS_DIR, id, 'brand.ts');
  const ts = require(join(ROOT, 'node_modules/typescript'));
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, () => ({}));
  if (!mod.exports.BRAND) throw new Error(`${file} debe exportar "export const BRAND: BrandConfig = { ... }"`);
  return mod.exports.BRAND;
}

/** Problems that would break the build or the app for brand <id>; empty array when the brand is complete. */
export function validateBrand(id) {
  const errors = [];
  const dir = join(BRANDS_DIR, id);
  if (!ID_RE.test(id)) errors.push(`id "${id}" inválido: minúsculas, dígitos y guiones (2-31 caracteres)`);
  if (!existsSync(dir)) return [missingBrand(id)];
  for (const f of REQUIRED_FILES) {
    if (!existsSync(join(dir, f))) errors.push(`falta brands/${id}/${f}`);
  }
  for (const sub of ['assets', 'resources']) {
    if (!existsSync(join(dir, sub))) continue;
    for (const f of readdirSync(join(dir, sub))) {
      const rel = `${sub}/${f}`;
      if (LEGACY_FLAT.test(rel)) {
        const want = REQUIRED_FILES.find((r) => r.startsWith(`${sub}/`) && r.endsWith(`/${f}`));
        errors.push(`brands/${id}/${rel} está fuera de su carpeta${want ? `: muévelo a brands/${id}/${want}` : ''} (docs/branding.md)`);
      }
    }
  }
  let b;
  try {
    b = loadBrand(id);
  } catch (e) {
    errors.push(`brand.ts no se puede leer: ${e.message}`);
    return errors;
  }
  const need = (path, ok, what) => {
    const v = path.split('.').reduce((o, k) => (o == null ? o : o[k]), b);
    if (!ok(v)) errors.push(`brand.ts › ${path}: ${what} (valor: ${JSON.stringify(v)})`);
  };
  const str = (v) => typeof v === 'string' && v.trim().length > 0;
  const hex = (v) => typeof v === 'string' && HEX_RE.test(v);
  need('id', (v) => v === id, `debe ser "${id}" (el nombre de la carpeta)`);
  for (const k of ['name', 'shortName', 'legalName', 'officialSiteUrl']) need(k, str, 'texto obligatorio');
  need('officialSiteUrl', (v) => /^https:\/\//.test(v || ''), 'debe empezar con https://');
  const asset = (folder) => (v) => str(v) && v.startsWith(`/assets/brand/${folder}/`)
    && existsSync(join(dir, 'assets', v.slice('/assets/brand/'.length)));
  need('logos.onDark', asset('logos'), 'debe ser /assets/brand/logos/<archivo> y existir en assets/logos/');
  need('logos.onLight', asset('logos'), 'debe ser /assets/brand/logos/<archivo> y existir en assets/logos/');
  need('logos.appIcon', asset('icons'), 'debe ser /assets/brand/icons/<archivo> y existir en assets/icons/');
  need('cards.savings', asset('cards'), 'debe ser /assets/brand/cards/<archivo> y existir en assets/cards/');
  need('cards.loan', asset('cards'), 'debe ser /assets/brand/cards/<archivo> y existir en assets/cards/');
  if (b.backgrounds?.login !== undefined) {
    need('backgrounds.login', asset('backgrounds'), 'opcional; si está, /assets/brand/backgrounds/<archivo> y debe existir');
  }
  need('institution.speiClabePrefix', (v) => /^\d{3}$/.test(v || ''), '3 dígitos (clave SPEI de la institución)');
  need('institution.accountNumberLengths', (v) => Array.isArray(v) && v.length > 0 && v.every((n) => Number.isInteger(n) && n > 0 && n !== 18),
    'lista de longitudes enteras (18 está reservada para CLABE)');
  need('colors.statusBar', hex, 'color #rrggbb');
  need('native.appId', (v) => /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(v || ''), 'identificador tipo dominio invertido (mx.institucion.movil)');
  need('native.appName', str, 'texto obligatorio');
  need('native.iconBackground', hex, 'color #rrggbb');
  need('native.splashBackground', hex, 'color #rrggbb');
  const hasDarkSymbol = existsSync(join(dir, DARK_SYMBOL));
  if (b.native?.splashBackgroundDark !== undefined || hasDarkSymbol) {
    need('native.splashBackgroundDark', hex, `opcional; color #rrggbb, siempre junto con ${DARK_SYMBOL}`);
    if (!hasDarkSymbol) errors.push(`falta brands/${id}/${DARK_SYMBOL}: brand.ts › native.splashBackgroundDark lo necesita`);
  }

  const scss = existsSync(join(dir, '_brand.scss')) ? readFileSync(join(dir, '_brand.scss'), 'utf8') : '';
  if (scss && !/@forward\s+['"]tokens['"]/.test(scss)) errors.push(`brands/${id}/_brand.scss debe hacer @forward 'tokens' with (...)`);
  if (scss) {
    // Compiling the theme with this brand catches misspelt tokens and invalid values.
    try {
      const sass = require(join(ROOT, 'node_modules/sass'));
      sass.compile(join(ROOT, 'src/theme/variables.scss'), {
        loadPaths: [join(ROOT, 'src/theme'), dir, join(ROOT, 'node_modules')],
        silenceDeprecations: ['import'],
        logger: sass.Logger.silent,
      });
    } catch (e) {
      errors.push(`_brand.scss no compila: ${String(e.message).split('\n')[0]}`);
    }
  }
  return errors;
}

/**
 * Legal texts of the institution, shown by the app. They are optional: without them the app says that the text is not
 * available, and nobody can accept the terms. An institution's texts are never shown under another brand.
 */
export const LEGAL_FILES = ['assets/legal/privacy.html', 'assets/legal/terms.html'];

/** Things that do not break the app but have to be solved before publishing it with brand <id>. */
export function brandWarnings(id) {
  const missing = (files) => files.filter((f) => !existsSync(join(BRANDS_DIR, id, f)));
  const english = LEGAL_FILES.map((f) => f.replace('.html', '.en.html'));
  const untranslated = missing(english);
  return [
    ...missing(LEGAL_FILES).map((f) => `falta brands/${id}/${f}: la app dirá que ese texto legal no está disponible`),
    // English is optional, but one text in each language on the same sign-up looks like a mistake.
    ...(untranslated.length < english.length ? untranslated : [])
      .map((f) => `falta brands/${id}/${f}: el otro texto legal sí está en inglés; este se verá en español`),
  ];
}

/**
 * True when brands/<id> belongs to this repository. The others are private, .gitignore leaves them out, and nothing here
 * may name them. It asks .gitignore and not the index, so it is also right in a copy whose files are not in git yet.
 */
export function isTrackedBrand(id) {
  return spawnSync('git', ['check-ignore', '-q', `brands/${id}/brand.ts`], { cwd: ROOT }).status === 1;
}

/**
 * Per-brand environment templates (env/README.md): brands/<id>/env/ holds these files and its README, and nothing else
 * that could hold real keys. The real files live in env/, which git ignores.
 */
export const ENV_DIR = join(ROOT, 'env');
export const ENV_TEMPLATES = ['.env.example', '.preprod.env.example', '.prod.env.example'];
export const ENV_REAL_FILES = ['.env', '.env.local', '.preprod.env', '.prod.env'];

/** Folder that holds the env templates of brand <id>. */
export function envDirOf(id) {
  return join(BRANDS_DIR, id, 'env');
}

/** Brand whose templates created the current env/*.env files (npm run env:init); null when it is not known. */
export function envBrandId() {
  const mark = join(ENV_DIR, '.brand');
  return existsSync(mark) ? readFileSync(mark, 'utf8').trim() || null : null;
}

const envKeys = (file) => readFileSync(file, 'utf8').split('\n')
  .map((l) => (l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/) || [])[1]).filter(Boolean);

/** Problems with the env templates of brand <id> (all three with the same keys); empty array when complete. */
export function validateBrandEnv(id) {
  const rel = `brands/${id}/env`;
  const dir = envDirOf(id);
  if (!existsSync(dir)) {
    return [`falta ${rel}/ con sus plantillas (${ENV_TEMPLATES.join(', ')}) y README.md: npm run brand:new las crea; ver env/README.md`];
  }
  const errors = [];
  for (const f of [...ENV_TEMPLATES, 'README.md']) {
    if (!existsSync(join(dir, f))) errors.push(`falta ${rel}/${f}`);
  }
  for (const f of ENV_REAL_FILES) {
    if (existsSync(join(dir, f))) errors.push(`${rel}/${f} es un archivo real (puede tener claves): muévelo a env/ o bórralo; en ${rel}/ solo van plantillas`);
  }
  const present = ENV_TEMPLATES.filter((f) => existsSync(join(dir, f)));
  if (present.length > 1) {
    const ref = new Set(envKeys(join(dir, present[0])));
    for (const f of present.slice(1)) {
      const keys = new Set(envKeys(join(dir, f)));
      const missing = [...ref].filter((k) => !keys.has(k));
      const extra = [...keys].filter((k) => !ref.has(k));
      if (missing.length || extra.length) {
        errors.push(`${rel}/${f} no tiene las mismas claves que ${rel}/${present[0]}`
          + `${missing.length ? ` · faltan: ${missing.join(', ')}` : ''}${extra.length ? ` · sobran: ${extra.join(', ')}` : ''}`);
      }
    }
  }
  return errors;
}

export function readJson(file) {
  return JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
}

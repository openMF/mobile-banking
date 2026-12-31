#!/usr/bin/env node
/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// Crea brands/<id>/ para una institución nueva a partir de una marca existente.
// Uso: npm run brand:new -- <id> [--name "Nombre de la institución"] [--from mifos]
//
// La marca queda completa y se puede activar y construir de inmediato; después se cambian sus colores, imágenes y datos.
//   brand.ts        nombres, id de Android propio y reglas de cuentas; lo que falta confirmar dice PENDIENTE
//   _brand.scss     solo los tokens principales: los tonos finos y la paleta de Ionic se derivan de ellos
//   assets/         imágenes de la marca origen (para reemplazar) y textos legales provisionales
//   resources/      ícono y splash de la marca origen (para reemplazar)
//   env/            plantillas de entorno y su README.md
//   README.md, .gitignore   para guardar la marca en su propio repositorio privado
// Guía: docs/branding.md.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRANDS_DIR, DEFAULT_BRAND, ENV_TEMPLATES, ID_RE, envDirOf, listBrands, loadBrand, validateBrand, validateBrandEnv } from './brand-lib.mjs';
import { withoutHeader } from '../license/file-headers.mjs';

const args = process.argv.slice(2);
const option = (flag, fallback) => {
  const i = args.indexOf(flag);
  if (i < 0) return fallback;
  const [, value] = args.splice(i, 2);
  if (!value || value.startsWith('--')) { console.error(`✗ falta el valor de ${flag}`); process.exit(2); }
  return value;
};
const from = option('--from', DEFAULT_BRAND);
const givenName = option('--name', '').trim();
const [id, ...rest] = args;
if (!id || !ID_RE.test(id) || rest.length) {
  console.error('Uso: npm run brand:new -- <id> [--name "Nombre de la institución"] [--from <marca>]   (id: minúsculas, dígitos y guiones)');
  process.exit(2);
}
if (!listBrands().includes(from)) { console.error(`✗ no existe brands/${from}`); process.exit(1); }
const dir = join(BRANDS_DIR, id);
if (existsSync(dir)) { console.error(`✗ brands/${id} ya existe`); process.exit(1); }

const name = givenName || id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const src = loadBrand(from);
const srcDir = join(BRANDS_DIR, from);
const q = (v) => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const html = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const write = (file, text) => writeFileSync(join(dir, file), text);
// Android ids are words of letters, digits and "_" that start with a letter.
const appId = `com.example.${id.replace(/-/g, '_')}`;

for (const sub of ['assets', 'resources']) {
  // The legal texts and other notes of an institution are never copied to another one.
  cpSync(join(srcDir, sub), join(dir, sub), { recursive: true, filter: (p) => p !== join(srcDir, 'assets', 'legal') });
}

write('brand.ts', `import type { BrandConfig } from '@core/brand/brand-config';

/**
 * ${name.replace(/\*\//g, '')}. Colores y fuente: ./_brand.scss. Imágenes y textos legales: ./assets/. Ícono y splash: ./resources/.
 * Entorno (gateway, tenant): ./env/. Significado de cada campo: src/app/core/brand/brand-config.ts de la app.
 */
export const BRAND: BrandConfig = {
  id: ${q(id)},
  name: ${q(name)},
  shortName: ${q(name)},
  // PENDIENTE: razón social completa.
  legalName: ${q(name)},
  // PENDIENTE: sitio oficial.
  officialSiteUrl: 'https://example.org',

  logos: {
    onDark: ${q(src.logos.onDark)},
    onLight: ${q(src.logos.onLight)},
    appIcon: ${q(src.logos.appIcon)},
  },

  cards: {
    savings: ${q(src.cards.savings)},
    loan: ${q(src.cards.loan)},
  },
${src.backgrounds?.login ? `
  // Foto opcional del login: sin ella queda el degradado de la marca.
  backgrounds: {
    login: ${q(src.backgrounds.login)},
  },
` : ''}
  institution: {
    // PENDIENTE: clave SPEI de 3 dígitos. «000» no coincide con ninguna CLABE real: toda CLABE se trata como SPEI.
    speiClabePrefix: '000',
    // PENDIENTE: longitudes de los números de cuenta propios.
    accountNumberLengths: [${src.institution.accountNumberLengths.join(', ')}],
  },

  colors: {
    statusBar: ${q(src.colors.statusBar)},
  },

  native: {
    // PENDIENTE: id definitivo. No se puede cambiar después de publicar la app en Google Play.
    appId: ${q(appId)},
    appName: ${q(name)},
    iconBackground: ${q(src.native.iconBackground)},
    splashBackground: ${q(src.native.splashBackground)},${src.native.splashBackgroundDark ? `
    splashBackgroundDark: ${q(src.native.splashBackgroundDark)},` : ''}
  },
};
`);

// The licence header is the app's, not the institution's: its brand does not inherit it.
const scss = withoutHeader(readFileSync(join(srcDir, '_brand.scss'), 'utf8'), '_brand.scss');
const cut = scss.indexOf('// ── Fine-tuning');
// Without that mark the file only has main tokens: it is copied whole.
const core = (cut > 0 ? `${scss.slice(0, cut).trimEnd().replace(/,$/, '')},\n);\n` : scss).replace(/^(\/\/.*\n|\s*\n)+/, '');
write('_brand.scss',
  `// ${name}: tokens de diseño (copiados de ${from}; cámbialos).\n` +
  '// Contrato y valores derivados: src/theme/_tokens.scss. Aquí basta con los tokens principales; cualquier token\n' +
  '// "fine-tuning" o la paleta de Ionic ($ionic-colors) se puede agregar si el derivado no convence.\n\n' + core);

mkdirSync(join(dir, 'assets/legal'), { recursive: true });
write('assets/legal/privacy.html', `<section id="pendiente">
  <h2>Texto provisional</h2>
  <p>PENDIENTE: ${html(name)} debe entregar su aviso de privacidad. Esta app no se puede publicar con este texto.</p>
</section>
`);
write('assets/legal/terms.html', `<ol>
  <li>
    <p>PENDIENTE: ${html(name)} debe entregar sus términos y condiciones. Esta app no se puede publicar con este texto.</p>
  </li>
</ol>
`);

const stages = { '.env.example': 'desarrollo', '.preprod.env.example': 'preproducción', '.prod.env.example': 'producción' };
mkdirSync(join(dir, 'env'));
for (const f of ENV_TEMPLATES) {
  // Drop the source brand's comments (they explain its own values); the values stay as a starting point.
  const values = readFileSync(join(envDirOf(from), f), 'utf8').split('\n').filter((l) => /^\s*[A-Za-z_]\w*\s*=/.test(l))
    .map((l) => l.replace(/^(officialInsitutionWebSiteUrl)=.*/, '$1=https://example.org')
      .replace(/^(SUPPORT_EMAIL|supportEmail)=.*/, '$1=soporte@example.org')).join('\n');
  write(`env/${f}`, `# ${name} · ${stages[f]}
# Plantilla: npm run env:init crea con ella el archivo real en env/ de la app. Aquí no van claves reales.
# PENDIENTE: gateway y tenant copiados de ${from}. Cambia BASE_URL, API_PREFIX, TENANT_ID, baseUrl y baseUrlapis
# (baseUrl y baseUrlapis = BASE_URL + API_PREFIX), el soporte y el sitio oficial.

${values}
`);
}
write('env/README.md', `# Entorno de ${name}

Solo plantillas, sin claves reales. Los archivos reales viven en \`env/\` de la app, que git ignora.

| Archivo | Uso | \`PRODUCTION\` / \`production\` |
|---|---|---|
| \`.env.example\` | desarrollo | \`false\` |
| \`.preprod.env.example\` | preproducción | \`true\` |
| \`.prod.env.example\` | producción | \`true\` |

| Dato | Valor | Estado |
|---|---|---|
| Gateway | \`BASE_URL\`, \`API_PREFIX\`, \`baseUrl\`, \`baseUrlapis\` | **PENDIENTE** (copiado de ${from}) |
| Tenant | \`TENANT_ID\` | **PENDIENTE** (copiado de ${from}) |
| Sitio oficial | \`officialInsitutionWebSiteUrl\`, igual que \`../brand.ts › officialSiteUrl\` | **PENDIENTE** |
| Soporte | \`SUPPORT_EMAIL\`, \`supportEmail\` | **PENDIENTE** |
| Gravitee | apagado; las claves reales, solo en \`env/*.env\` de la app | — |
`);
write('README.md', `# ${name}: marca de la app de banca móvil

Todo lo que identifica a la institución en la app. **No contiene el código de la app.** Este repositorio debe ser privado.

| Carpeta o archivo | Contenido |
|---|---|
| \`brand.ts\` | nombres, logos, clave SPEI, longitudes de cuenta, identidad de la app (Android y iOS) |
| \`_brand.scss\` | colores y fuente |
| \`assets/\` | logos, ícono, tarjetas, encabezados, fondos y textos legales (\`legal/\`) |
| \`resources/\` | ícono y pantalla de inicio de Android y iOS |
| \`env/\` | plantillas de entorno (gateway, tenant, soporte) y su README |

## Uso

Dentro de tu copia de la app:

\`\`\`bash
git clone <este repositorio> brands/${id}
npm run brand:use -- ${id}
npm run env:init -- --force
npm run verify
\`\`\`

La firma (keystore) y las claves de Google Play no van en ningún repositorio.
`);
write('.gitignore', `# Only templates go in env/: real settings may hold keys.
env/.env
env/.env.local
env/.preprod.env
env/.prod.env
*.jks
*.keystore
*.p12
*play_key*.json
.DS_Store
Thumbs.db
`);

const errors = [...validateBrand(id), ...validateBrandEnv(id)];
if (errors.length) {
  console.error(`✗ brands/${id} se creó, pero no está completa:\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
console.log(`✓ Creada brands/${id} (${name}) a partir de brands/${from}. Ya se puede activar y construir:
  npm run brand:use -- ${id}  →  npm run env:init -- --force  →  npm run verify

Para que sea la marca de la institución, cambia:
  1. brand.ts          lo que dice PENDIENTE: razón social, sitio, clave SPEI, cuentas, id de la app (hoy ${appId})
  2. _brand.scss       colores y fuente
  3. assets/           logos/, icons/, cards/, headers/, backgrounds/ (mismos nombres de archivo)
  4. assets/legal/     aviso de privacidad y términos que entregue la institución (en inglés, opcional: *.en.html)
  5. resources/        icon/ y splash/ para Android y iOS
  6. env/              gateway, tenant, soporte y sitio en las 3 plantillas

git ignora brands/${id}/: guárdala en su propio repositorio privado (cd brands/${id} && git init -b main).
Guía completa: docs/branding.md`);

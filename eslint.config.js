/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

const js = require('@eslint/js');
const angularEslintPlugin = require('@angular-eslint/eslint-plugin');
const angularTemplateParser = require('@angular-eslint/template-parser');
const angularTemplatePlugin = require('@angular-eslint/eslint-plugin-template');
const angularUtils = require('@angular-eslint/utils');
const typescriptEslint = require('@typescript-eslint/eslint-plugin');
const typescriptParser = require('@typescript-eslint/parser');

module.exports = [
  js.configs.recommended,
  {
    ignores: ['node_modules/**', 'dist/**', 'www/**', 'android/**', 'e2e/**', 'setenv.ts', 'protractor.conf.js', 'karma.conf.js', 'src/assets/**', 'brands/**/*.html', 'src/main.ts', 'src/types/**', 'src/zone-flags.ts', '*.js', '*.json', 'projects/**/*']
  },
  {
    // Scripts de herramientas para agentes y CI (Node, no entran al APK).
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      ecmaVersion: 2022,
      globals: { console: 'readonly', process: 'readonly' }
    },
    rules: {
      'no-control-regex': 'off'
    }
  },
  {
    files: ['src/**/*.ts', 'brands/**/*.ts'],
    languageOptions: {
      parser: typescriptParser,
      parserOptions: {
        project: ['tsconfig.json', 'tsconfig.app.json', 'tsconfig.spec.json'],
        tsconfigRootDir: __dirname,
        sourceType: 'module',
        ecmaVersion: 2022
      },
      globals: {
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        location: 'readonly',
        history: 'readonly',
        fetch: 'readonly',
        FormData: 'readonly',
        Blob: 'readonly',
        File: 'readonly',
        FileReader: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        Headers: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        crypto: 'readonly',
        performance: 'readonly',
        MutationObserver: 'readonly',
        IntersectionObserver: 'readonly',
        ResizeObserver: 'readonly',
        CustomEvent: 'readonly',
        Event: 'readonly',
        KeyboardEvent: 'readonly',
        MouseEvent: 'readonly',
        TouchEvent: 'readonly',
        PointerEvent: 'readonly',
        FocusEvent: 'readonly',
        InputEvent: 'readonly',
        SubmitEvent: 'readonly',
        ChangeEvent: 'readonly',
        ClipboardEvent: 'readonly',
        DragEvent: 'readonly',
        WheelEvent: 'readonly',
        AnimationEvent: 'readonly',
        TransitionEvent: 'readonly',
        ProgressEvent: 'readonly',
        ErrorEvent: 'readonly',
        PromiseRejectionEvent: 'readonly',
        CloseEvent: 'readonly',
        HashChangeEvent: 'readonly',
        PageTransitionEvent: 'readonly',
        PopStateEvent: 'readonly',
        StorageEvent: 'readonly',
        BeforeUnloadEvent: 'readonly',
        SecurityPolicyViolationEvent: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        matchMedia: 'readonly',
        alert: 'readonly',
        confirm: 'readonly',
        prompt: 'readonly',
        btoa: 'readonly',
        atob: 'readonly',
        MediaQueryList: 'readonly',
        MediaQueryListEvent: 'readonly',
        queueMicrotask: 'readonly',
        HTMLIonAlertElement: 'readonly'
      }
    },
    plugins: {
      '@angular-eslint': angularEslintPlugin,
      '@typescript-eslint': typescriptEslint
    },
    rules: {
      // Angular ESLint rules
            '@angular-eslint/component-class-suffix': 'off',
            '@angular-eslint/component-selector': [
              'error',
              { type: 'element', prefix: 'app', style: 'kebab-case' }
            ],
            '@angular-eslint/directive-class-suffix': 'error',
            '@angular-eslint/directive-selector': [
              'error',
              { type: 'attribute', prefix: 'app', style: 'camelCase' }
            ],
            '@angular-eslint/no-empty-lifecycle-method': 'warn',
            '@angular-eslint/no-input-rename': 'error',
            '@angular-eslint/no-output-native': 'error',
            '@angular-eslint/no-output-rename': 'error',
            '@angular-eslint/pipe-prefix': 'error',
            '@angular-eslint/use-pipe-transform-interface': 'error',
            '@angular-eslint/no-inputs-metadata-property': 'error',
            '@angular-eslint/no-outputs-metadata-property': 'error',
            '@angular-eslint/prefer-host-metadata-property': 'off',
            '@angular-eslint/use-injectable-provided-in': 'error',
            '@angular-eslint/prefer-inject': 'warn',
            '@angular-eslint/prefer-standalone': 'off',
            '@angular-eslint/no-lifecycle-call': 'error',
            '@angular-eslint/use-lifecycle-interface': 'error',
            '@angular-eslint/relative-url-prefix': 'off',

      // TypeScript ESLint rules
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-empty-interface': 'warn',
      '@typescript-eslint/no-inferrable-types': 'warn',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-parameter-properties': 'off',
      '@typescript-eslint/triple-slash-reference': 'error',
      '@typescript-eslint/consistent-type-imports': 'warn',
      '@typescript-eslint/consistent-type-exports': 'warn',
      '@typescript-eslint/no-unnecessary-type-constraint': 'warn',

      // Base ESLint rules
      // no-undef is disabled for TS files: TypeScript already reports undefined
      // identifiers at compile time (official typescript-eslint recommendation).
      'no-undef': 'off',
      'no-console': 'warn',
      'no-debugger': 'warn',
      'no-alert': 'warn',
      'no-duplicate-imports': 'warn',
      'no-unused-vars': 'off',
      'prefer-const': 'warn',
      'no-var': 'error',
      'eqeqeq': ['warn', 'smart'],
      'curly': ['error', 'all'],
      'dot-notation': 'warn',
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-empty-function': 'warn',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'warn',
      'no-self-compare': 'warn',
      'no-throw-literal': 'error',
      'no-unused-expressions': ['warn', { allowShortCircuit: true, allowTernary: true }],
      'prefer-template': 'warn',
      'prefer-arrow-callback': 'warn',
      'prefer-spread': 'warn',
      'prefer-rest-params': 'warn',
      'object-shorthand': 'warn',
      'prefer-destructuring': ['warn', { array: false, object: true }],
      'lines-between-class-members': 'warn',
      'max-classes-per-file': ['warn', 1],
      'no-redeclare': 'off',
      'no-useless-escape': 'off',
      'no-async-promise-executor': 'off',
      'no-unreachable': 'off',
      'no-useless-assignment': 'off'
    }
  },
  {
    files: ['src/**/*.spec.ts', 'src/**/*.test.ts'],
    languageOptions: {
      globals: {
        describe: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        jasmine: 'readonly',
        xdescribe: 'readonly',
        xit: 'readonly',
        fit: 'readonly',
        fdescribe: 'readonly',
        spyOn: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        fail: 'readonly',
        pending: 'readonly'
      }
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'no-console': 'off',
      'no-undef': 'off'
    }
  },
  {
    files: ['src/**/*.html'],
    languageOptions: {
      parser: require('@angular-eslint/template-parser'),
      parserOptions: {
        project: ['tsconfig.json', 'tsconfig.app.json', 'tsconfig.spec.json']
      }
    },
    plugins: {
      '@angular-eslint/template': angularTemplatePlugin
    },
    rules: {
      '@angular-eslint/template/attributes-order': 'warn',
      '@angular-eslint/template/banana-in-box': 'error',
      '@angular-eslint/template/click-events-have-key-events': 'warn',
      '@angular-eslint/template/eqeqeq': 'warn',
      '@angular-eslint/template/no-autofocus': 'warn',
      '@angular-eslint/template/no-negated-async': 'error',
      '@angular-eslint/template/valid-aria': 'warn',
      '@angular-eslint/template/alt-text': 'warn',
      '@angular-eslint/template/elements-content': 'warn',
      '@angular-eslint/template/label-has-associated-control': 'warn',
      '@angular-eslint/template/mouse-events-have-key-events': 'warn',
      '@angular-eslint/template/no-positive-tabindex': 'warn',
      '@angular-eslint/template/no-interpolation-in-attributes': 'warn'
    }
  }
];
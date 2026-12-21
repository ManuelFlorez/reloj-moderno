import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/',
      'test-results/',
      'playwright-report/',
      'blob-report/',
      '_site/',
    ],
  },
  js.configs.recommended,
  {
    files: ['sw.js'],
    languageOptions: {
      globals: {
        ...globals.serviceworker,
      },
    },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      // El código de la página usa bloques catch vacíos a propósito
      // (por ejemplo, para ignorar rechazos al salir de pantalla completa).
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
];

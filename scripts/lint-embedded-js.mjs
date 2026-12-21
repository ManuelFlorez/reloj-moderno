import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(root, 'index.html');
const html = await readFile(htmlPath, 'utf8');

// Extrae los <script> incrustados (sin src) para lintarlos con la misma
// configuración que el resto del proyecto. No se modifica index.html.
const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1]);

if (inlineScripts.length === 0) {
  console.error('No se encontró ningún <script> incrustado en index.html.');
  process.exit(1);
}

const eslint = new ESLint({ cwd: root });
let errorCount = 0;
let warningCount = 0;

for (const [index, code] of inlineScripts.entries()) {
  const results = await eslint.lintText(code, {
    filePath: path.join(root, `index.html.inline-${index}.js`),
  });

  for (const result of results) {
    errorCount += result.errorCount;
    warningCount += result.warningCount;
    if (result.messages.length === 0) continue;

    const formatter = await eslint.loadFormatter('stylish');
    const output = await formatter.format([result]);
    console.log(output.trimEnd());
  }
}

if (errorCount > 0 || warningCount > 0) {
  console.error(
    `\nJS incrustado en index.html: ${errorCount} error(es), ${warningCount} advertencia(s).`,
  );
  process.exit(1);
}

console.log(`JS incrustado en index.html validado (${inlineScripts.length} bloque(s)).`);

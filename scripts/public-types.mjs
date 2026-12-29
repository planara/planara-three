import { readFile, writeFile } from 'node:fs/promises';
import { format } from 'prettier';

const file = new URL('../dist/index.d.ts', import.meta.url);

const declarations = await readFile(file, 'utf8');

// Проверяем, что в публичные декларации не попали внутренние теги и локальные алиасы проекта
if (/@internal\b|from ['"]@\//.test(declarations))
  throw new Error('Public declarations contain an internal tag or a local alias.');

// CameraAxesGizmo использует Symbol.dispose
const reference = '/// <reference lib="esnext.disposable" />\n';

// Старый moduleResolution: node не всегда разрешает подмодули three/addons через package exports
const normalized = declarations.replaceAll('three/addons/controls/', 'three/examples/jsm/controls/');

const formatted = await format(normalized, {
  parser: 'typescript',
  singleQuote: true,
  printWidth: 100,
});

await writeFile(file, reference + formatted);

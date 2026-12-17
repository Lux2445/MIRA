import { readFile, writeFile } from 'node:fs/promises';
const root = 'datasets/slovo-509';
const metadata = JSON.parse(await readFile(`${root}/metadata.json`, 'utf8'));
const classes = JSON.parse(await readFile(`${root}/classes.json`, 'utf8'));
const report = { ...metadata, classes };
await writeFile('docs/vocabulary-509.json', JSON.stringify(report, null, 2));
await writeFile(
  'docs/WORDS-509.md',
  '# Словарь: 509 классов РЖЯ\n\n' +
    classes
      .slice()
      .sort((a, b) => a.localeCompare(b, 'ru'))
      .map((label, i) => `${i + 1}. ${label}`)
      .join('\n') +
    '\n',
);
console.log(JSON.stringify(metadata));

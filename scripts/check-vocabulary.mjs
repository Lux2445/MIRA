import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
const classes = JSON.parse(await readFile('datasets/slovo-509/classes.json', 'utf8'));
const { items } = await (await fetch('http://127.0.0.1:3001/api/signs')).json();
assert.equal(classes.length, 509);
assert.ok(
  classes.every((label) => items.some((s) => s.label === label && s.approved && s.videoUrl)),
);
let translated = 0;
for (let i = 0; i < classes.length; i += 60) {
  const batch = classes.slice(i, i + 60);
  const response = await fetch('http://127.0.0.1:3001/api/translate/text-to-sign', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: batch.join(' ') }),
  });
  assert.ok(response.ok);
  const result = await response.json();
  assert.deepEqual(result.unsupported, []);
  assert.equal(result.supportedCount, batch.length);
  translated += result.supportedCount;
}
const model = await (await fetch('http://127.0.0.1:8000/models/active')).json();
assert.equal(model.classes.length, 509);
assert.ok(classes.every((label) => model.classes.includes(label)));
const report = {
  dictionaryEntries: items.length,
  modelClasses: model.classes.length,
  newClasses: 500,
  reverseTranslationChecked: translated,
  activeModel: model.id,
  testAccuracy: model.metrics.accuracy,
  checkedAt: new Date().toISOString(),
};
await writeFile('docs/vocabulary-check.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

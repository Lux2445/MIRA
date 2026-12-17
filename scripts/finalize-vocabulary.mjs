import { readFile, writeFile } from 'node:fs/promises';
const ids = ['slovo-509-gru', 'slovo-509-trajectory-gru'];
const candidates = [];
for (const id of ids) {
  const c = JSON.parse(await readFile(`models/${id}/config.json`, 'utf8'));
  candidates.push({
    id,
    featureVersion: c.featureVersion,
    validationLoss: Math.min(...c.history.map((h) => h.validationLoss)),
    testAccuracy: c.metrics.accuracy,
    macroF1: c.metrics.macroF1,
    testSamples: c.metrics.testSamples,
  });
}
candidates.sort((a, b) => a.validationLoss - b.validationLoss);
const chosen = candidates[0];
const response = await fetch('http://127.0.0.1:8000/activate', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ id: chosen.id }),
});
if (!response.ok) throw new Error(await response.text());
const active = await response.json();
if (active.classes.length !== 509) throw new Error('Incorrect class count');
const report = {
  selectionRule: 'Lowest validation loss; test scores not used for selection',
  active: chosen.id,
  candidates,
};
await writeFile('docs/vocabulary-models.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

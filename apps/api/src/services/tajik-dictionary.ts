import { readFile } from 'node:fs/promises';

const entries = JSON.parse(
  await readFile(new URL('../../../../packages/shared/data/tajik.json', import.meta.url), 'utf8'),
) as [string, string][];
export const normalizeWord = (value: string) =>
  value
    .normalize('NFC')
    .toLocaleLowerCase('ru')
    .replaceAll('ё', 'е')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .trim();
const reverse = new Map<string, string[]>();
for (const [ru, tg] of entries) {
  const key = normalizeWord(tg),
    label = normalizeWord(ru);
  reverse.set(key, [...new Set([...(reverse.get(key) || []), label])]);
}
// Common spellings on a Russian keyboard; keep other letters unmodified.
for (const [alias, word] of [
  ['сулх', 'сулҳ'],
  ['ха', 'ҳа'],
  ['мехрубон', 'меҳрубон'],
])
  reverse.set(alias, reverse.get(word)!);
const maxWords = Math.max(...[...reverse.keys()].map((word) => word.split(/\s+/).length), 2);

export const savedPhrases = JSON.parse(
  await readFile(new URL('../../../../packages/shared/data/phrases.json', import.meta.url), 'utf8'),
) as { text: string; tajik: string; words: string[] }[];
const phraseKey = (value: string) =>
  normalizeWord(value)
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const phraseWords = new Map(
  savedPhrases.flatMap((phrase) =>
    [phrase.text, phrase.tajik].map((text) => [phraseKey(text), phrase.words] as const),
  ),
);

export function resolveSignText(input: string, available: Iterable<string>) {
  const labels = [...available];
  const known = new Set(labels.map(normalizeWord));
  const tokens: { text: string; label: string | null }[] = [];
  const matchedPhrases: string[] = [];
  for (const part of input.split(/[.!?;\n]+/u).filter((part) => part.trim())) {
    const words = phraseWords.get(phraseKey(part));
    if (words) {
      matchedPhrases.push(part.trim());
      tokens.push(
        ...words.map((text) => ({
          text,
          label: known.has(normalizeWord(text)) ? normalizeWord(text) : null,
        })),
      );
    } else tokens.push(...resolveSignWords(part, labels));
  }
  return { tokens, matchedPhrases };
}

export function resolveSignWords(input: string, available: Iterable<string>) {
  const known = new Set([...available].map(normalizeWord));
  const limit = Math.max(maxWords, ...[...known].map((word) => word.split(/\s+/).length));
  const tokens = [
    ...input
      .normalize('NFC')
      .toLocaleLowerCase('ru')
      .matchAll(/[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*/gu),
  ];
  const result: { text: string; label: string | null }[] = [];
  for (let i = 0; i < tokens.length; ) {
    let found = false;
    for (let count = Math.min(limit, tokens.length - i); count >= 1; count--) {
      const last = tokens[i + count - 1];
      const phrase = input
        .normalize('NFC')
        .toLocaleLowerCase('ru')
        .slice(tokens[i].index!, last.index! + last[0].length);
      // Never merge across punctuation into a different dictionary expression.
      if (!/^[\p{L}\p{M}\p{N}\s-]+$/u.test(phrase)) continue;
      const key = normalizeWord(phrase.replace(/\s+/g, ' '));
      const candidates = reverse.get(key) || [];
      const label = known.has(key) ? key : candidates.find((candidate) => known.has(candidate));
      if (label) {
        result.push({ text: phrase, label });
        i += count;
        found = true;
        break;
      }
    }
    if (!found) {
      result.push({ text: tokens[i][0], label: null });
      i++;
    }
  }
  return result;
}

import phrases from '../../../../packages/shared/data/phrases.json';
export const basicPhrases = phrases;
export const normalizeWord = (value: string) =>
  value
    .toLocaleLowerCase('ru')
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .trim();

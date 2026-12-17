import entries from '../../../../packages/shared/data/tajik.json';
// Written Tajik glosses of RSL labels, NOT a Tajik Sign Language model.
// Draft translations: ambiguous isolated words need review by a native speaker.
export type OutputLanguage = 'ru' | 'tg';

export const normalizeLabel = (label: string) =>
  label
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/[.!?]+$/u, '')
    .trim();
export const tajikGlosses: Record<string, string> = Object.fromEntries(
  entries.map(([ru, tg]) => [normalizeLabel(ru), tg]),
);
export function translateLabel(label: string, language: OutputLanguage): string {
  return language === 'ru'
    ? label
    : (tajikGlosses[normalizeLabel(label)] ?? `[нет перевода: ${label}]`);
}

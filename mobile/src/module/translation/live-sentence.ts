import { composeSentence } from './sentence';
export type LiveSentence = { prefix: string; words: string[]; text: string };
export const emptySentence = (): LiveSentence => ({
  prefix: '',
  words: [],
  text: '',
});
export function appendSign(state: LiveSentence, word: string): LiveSentence {
  const clean = word.trim();
  if (!clean) return state;
  const words = [...state.words, clean];
  return {
    prefix: state.prefix,
    words,
    text: [state.prefix, composeSentence(words.join(' '))]
      .filter(Boolean)
      .join(' '),
  };
}
// A manual edit or explicit boundary protects completed text from later formatting.
export function editSentence(text: string): LiveSentence {
  return { prefix: text, words: [], text };
}
export function finishSentence(state: LiveSentence): LiveSentence {
  return editSentence(state.text);
}

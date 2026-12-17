// Conservative local grammar: preserve word order and unknown words.
// This formats isolated recognized words; it does not translate RSL grammar.
const verbs: Record<string, string[]> = {
  хотеть: ['хочу', 'хочешь', 'хочет', 'хотим', 'хотите', 'хотят'],
  любить: ['люблю', 'любишь', 'любит', 'любим', 'любите', 'любят'],
  работать: [
    'работаю',
    'работаешь',
    'работает',
    'работаем',
    'работаете',
    'работают',
  ],
  знать: ['знаю', 'знаешь', 'знает', 'знаем', 'знаете', 'знают'],
  понимать: [
    'понимаю',
    'понимаешь',
    'понимает',
    'понимаем',
    'понимаете',
    'понимают',
  ],
  читать: ['читаю', 'читаешь', 'читает', 'читаем', 'читаете', 'читают'],
  пить: ['пью', 'пьёшь', 'пьёт', 'пьём', 'пьёте', 'пьют'],
  идти: ['иду', 'идёшь', 'идёт', 'идём', 'идёте', 'идут'],
  делать: ['делаю', 'делаешь', 'делает', 'делаем', 'делаете', 'делают'],
};
const persons: Record<string, number> = {
  я: 0,
  ты: 1,
  он: 2,
  она: 2,
  оно: 2,
  мы: 3,
  вы: 4,
  они: 5,
};
const objects: Record<string, Record<string, string>> = {
  хотеть: { вода: 'воды', хлеб: 'хлеба' },
  пить: { вода: 'воду' },
  читать: { книга: 'книгу', газета: 'газету' },
  любить: {
    мама: 'маму',
    папа: 'папу',
    семья: 'семью',
    ты: 'тебя',
    он: 'его',
    она: 'её',
    я: 'меня',
  },
};
export function composeSentence(input: string): string {
  const phrase = input
    .trim()
    .toLocaleLowerCase('ru')
    .replaceAll('ё', 'е')
    .replace(/[,.!?]/g, '')
    .replace(/\s+/g, ' ');
  const conversational: Record<string, string> = {
    'мне тебе любить': 'Я тебя люблю.',
    'мне ты любить': 'Я тебя люблю.',
    'я тебе любить': 'Я тебя люблю.',
    'меня ты любить': 'Я тебя люблю.',
    'меня тебе любить': 'Я тебя люблю.',
    'я ты любить': 'Я тебя люблю.',
    'я тебя любить': 'Я тебя люблю.',
    'я тебя люблю': 'Я тебя люблю.',
    'я ты не любить': 'Я тебя не люблю.',
    'я не ты любить': 'Я не тебя люблю.',
    'привет мир': 'Привет, мир!',
    'как твой дела': 'Как твои дела?',
    'как твои дела': 'Как твои дела?',
    'как тебя звать': 'Как тебя зовут?',
    'как тебя зовут': 'Как тебя зовут?',
    'как твой имя': 'Как тебя зовут?',
    'как твой настроение': 'Как твоё настроение?',
    'как твое настроение': 'Как твоё настроение?',
    'что делать': 'Что делать?',
    'что ты делать': 'Что ты делаешь?',
    'что делаешь': 'Что делаешь?',
    'где ты работать': 'Где ты работаешь?',
    'где ты работаешь': 'Где ты работаешь?',
  };
  if (conversational[phrase]) return conversational[phrase];
  return input
    .trim()
    .split(/(?<=[.!?])\s+|\n+/u)
    .filter(Boolean)
    .map(part => {
      const tokens = part
        .trim()
        .replace(/\s+([,.!?])/g, '$1')
        .split(/\s+/);
      const clean = (word: string) =>
        word.toLocaleLowerCase('ru').replace(/[,.!?]+$/u, '');
      // Do not change tense when the user already supplied a time marker or auxiliary.
      const timeSpecified = tokens.some(t =>
        /^(вчера|завтра|буду|будешь|будет|будем|будете|будут|был|была|были)$/.test(
          clean(t),
        ),
      );
      let person: number | undefined;
      let previousVerb: string | undefined;
      for (let i = 0; i < tokens.length; i++) {
        const word = clean(tokens[i]);
        const punctuation = tokens[i].slice(word.length);
        if (previousVerb && objects[previousVerb]?.[word]) {
          tokens[i] = objects[previousVerb][word] + punctuation;
          previousVerb = undefined;
          continue;
        }
        previousVerb = undefined;
        if (word in persons) {
          person = persons[word];
          continue;
        }
        if (word === 'не') continue;
        if (person !== undefined && verbs[word] && !timeSpecified) {
          tokens[i] = verbs[word][person] + punctuation;
          previousVerb = word;
          person = undefined;
        }
      }
      let result = tokens.join(' ');
      result = result.charAt(0).toLocaleUpperCase('ru') + result.slice(1);
      return /[.!?]$/.test(result) ? result : result + '.';
    })
    .join(' ');
}

export function removeLastWord(text: string): string {
  return text
    .trimEnd()
    .replace(/\S+\s*$/u, '')
    .trimEnd();
}

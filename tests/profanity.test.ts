import { describe, expect, it } from 'vitest';
import { RANDOM_CAT_NAMES } from '../src/core/constants';
import { containsProfanity, isNameAllowed } from '../src/core/profanity';

describe('RU/EN profanity & obscenity filter', () => {
  it('blocks Russian profanity, stems, vulgarity, slurs, and obfuscated variants', () => {
    const blocked = [
      'хуй',
      'хуйня',
      'нахуй',
      'пизда',
      'пиздец',
      'блять',
      'блядь',
      'ебать',
      'долбоеб',
      'мудак',
      'сука',
      'шлюха',
      'пидор',
      'гандон',
      'порно',
      'минет',
      'дрочить',
      'гитлер',
      // Spaced / punctuated / repeated / leetspeak / mixed scripts
      'х.у.й',
      'х у й',
      'б л я т ь',
      'п_и_з_д_а',
      'хууууй',
      'xуй',
      'п1зд@',
      'cук4',
      'бл9ть',
      'мурхуй',
      'котикхуй',
      // Russian mat in Latin translit
      'cyka',
      'blyat',
      'pizdec',
      'nahui',
      'dolboeb',
      'pidor',
      'gandon',
      'shluha',
    ];
    for (const sample of blocked) {
      expect(containsProfanity(sample), `Expected blocked: ${sample}`).toBe(true);
      expect(isNameAllowed(sample)).toBe(false);
    }
  });

  it('blocks English profanity, NSFW terms, slurs, and leetspeak evasions', () => {
    const blocked = [
      'fuck',
      'fuuuuck',
      'f*u*c*k',
      'f u c k',
      'motherfucker',
      'shit',
      'sh1t',
      'bitch',
      'b!tch',
      'cunt',
      'asshole',
      'dick',
      'pussy',
      'whore',
      'slut',
      'porn',
      'p0rn',
      'sex',
      's3x',
      'hentai',
      'onlyfans',
      'nigger',
      'n1gger',
      'faggot',
      'hitler',
      'nazi',
      'dildo',
    ];
    for (const sample of blocked) {
      expect(containsProfanity(sample), `Expected blocked: ${sample}`).toBe(true);
    }
  });

  it('allows all innocent random cat names and Scunthorpe safe words', () => {
    for (const name of RANDOM_CAT_NAMES) {
      expect(containsProfanity(name), `False positive on random cat name: ${name}`).toBe(false);
      expect(isNameAllowed(name)).toBe(true);
    }

    const safeWords = [
      'Тамерлан',
      'Котик',
      'Ребёнок',
      'Кораблик',
      'Хлебушек',
      'Страховщик',
      'Классика',
      'Лебедь',
      'Финалист',
      'Командир',
      'Мандарин',
      'Мебельщик',
      'Анализ',
      'ClassicCat',
      'Butterfly',
      'Assistant',
      'Kitten',
      'Pusheen',
      'GrassHopper',
      'PassMaster',
      'Muffin',
      'Fluffy',
      '🐈‍⬛Мур123!',
      'Игрок',
    ];
    for (const sample of safeWords) {
      expect(containsProfanity(sample), `False positive on safe word: ${sample}`).toBe(false);
      expect(isNameAllowed(sample)).toBe(true);
    }
  });
});

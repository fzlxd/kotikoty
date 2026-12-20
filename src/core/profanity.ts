// Pure client+server RU/EN profanity, vulgarity, slur, and evasion filter (zero DOM/Node deps).
// Uses safe-word masking, dual Cyrillic/Latin homoglyph+leetspeak folding, repeat collapsing,
// and exact word-boundary checks for short tokens to prevent Scunthorpe false positives.

const SAFE_RU_WORDS: readonly string[] = [
  'профессионал', 'муниципал', 'оригинал', 'трибунал', 'коммунал', 'кардинал', 'персонал',
  'расслабл', 'употребл', 'оскорбл', 'потребл', 'ослабл', 'ансамбл', 'космонавт', 'скипидар',
  'мандарин', 'командир', 'команда', 'мандат', 'бегемот', 'серебр', 'страхов', 'страху',
  'ребенок', 'ребят', 'корабл', 'дубляж', 'стебел', 'таблиц', 'мебел', 'рубл', 'хлеб',
  'сабл', 'штрих', 'псих', 'муха', 'уха', 'чешуя', 'статуя', 'сбруя', 'колеб', 'тебя',
  'себя', 'небес', 'небо', 'греб', 'хреб', 'лебед', 'анализ', 'канал', 'банал', 'пенал',
  'финал', 'журнал', 'сигнал', 'арсенал', 'персик', 'шустрик', 'пушок', 'снежок', 'барсик',
  'ириска', 'клепа', 'карамел', 'пломбир', 'тимоша', 'алиса', 'марсик', 'бусинк', 'лапка',
  'кокос', 'симба', 'милка', 'огонек', 'мурзик', 'мур', 'негрит', 'кис', 'котик',
];

const SAFE_EN_WORDS: readonly string[] = [
  'circumst', 'accumulat', 'assistant', 'assassin', 'therapist', 'scunthorpe', 'butterfly',
  'cucumber', 'cocktail', 'peacock', 'hancock', 'document', 'analysis', 'personal', 'classic',
  'analyst', 'arsenal', 'snicker', 'snigger', 'buttress', 'pusheen', 'cumber', 'button',
  'butter', 'muffin', 'fluffy', 'kitten', 'scrape', 'class', 'glass', 'grass', 'scrap',
  'grape', 'drape', 'shell', 'skill', 'hello', 'title', 'titan', 'canal', 'banal', 'final',
  'penal', 'pass', 'bass', 'mass', 'push', 'bush',
];

const RU_STRONG_STEMS: readonly string[] = [
  // Core mat roots & derived prefixes
  'хуй', 'хуя', 'хуе', 'хуи', 'хую', 'наху', 'поху', 'охуе', 'ахуе', 'ниху', 'заху',
  'пизд', 'пздц', 'пизж', 'бляд', 'блять', 'блят', 'блядь', 'бляди', 'бляду',
  'ебат', 'ебал', 'ебан', 'ебну', 'ебуч', 'еблан', 'ебло', 'еблы', 'ебш', 'ебыр', 'ебтв',
  'въеб', 'выеб', 'заеб', 'наеб', 'обоеб', 'отъеб', 'отеб', 'поеб', 'приеб', 'проеб',
  'разъеб', 'разеб', 'съеб', 'уеб', 'долбоеб', 'мозгоеб', 'остоеб', 'мудак', 'мудил',
  'мудозв', 'мудоеб', 'пидор', 'пидар', 'пидр', 'педик', 'педераст', 'гомик', 'гандон',
  'гондон', 'залуп', 'шлюх', 'шлюш', 'шалав', 'проститут', 'сучк', 'сучар', 'сцук',
  // Sexual / explicit / hate / slur stems
  'пенис', 'вагин', 'клитор', 'мошонк', 'минет', 'кунилингус', 'порно', 'порнух',
  'дроч', 'сперм', 'траха', 'трахн', 'изнасил', 'педофил', 'зоофил', 'инцест',
  'говн', 'дерьм', 'обоср', 'выср', 'жопа', 'жопн', 'перд', 'обосс', 'ублюд',
  'вырод', 'мраз', 'тварь', 'херн', 'нахер', 'похер', 'гитлер', 'нацист', 'фашист',
  'свастик', 'чурк', 'хачик', 'жидов', 'ниггер', 'нигер', 'пися', 'писюн', 'сись',
  'ахуй', 'охуй', 'нифиг', 'епты', 'ептв', 'бля9', 'пиз9', 'бл9',
];

const RU_SHORT_TOKENS: ReadonlySet<string> = new Set([
  'бля', 'бл', 'сук', 'сука', 'суки', 'суку', 'хер', 'хера', 'херу', 'член', 'чмо', 'лох',
  'секс', 'анал', 'орал', 'сру', 'срать', 'ссу', 'ссать', 'ебу', 'еб', 'яйца', 'сиськи',
  'титки', 'негр', 'даун', 'дебил', 'мрази', 'конча', 'оргия', 'хуи', 'хуй', 'пох', 'нах',
  'пнх', 'мля', 'мляд', 'жоп', 'срак', 'кака', 'хрен', 'трах', 'урод', 'лохи',
]);

const TRANSLIT_STRONG_STEMS: readonly string[] = [
  'nahui', 'nahuy', 'pohui', 'pohuy', 'ohuet', 'ahuet', 'pizd', 'pzdc', 'blyat', 'blyad',
  'bliat', 'ebat', 'ebal', 'eban', 'eblan', 'ebuch', 'zaeb', 'naeb', 'ueban', 'dolboeb',
  'yebat', 'yeban', 'suka', 'syka', 'cyka', 'suchka', 'sychka', 'pidor', 'pidar', 'pidr',
  'pedik', 'gandon', 'gondon', 'mudak', 'mudila', 'zalup', 'shluha', 'shlyuha', 'shalava',
  'droch', 'porno', 'minet', 'govno', 'zhopa', 'jopa', 'ublyud', 'gitler', 'huy', 'naxui',
  'naxuy', 'poxui', 'poxuy', 'xyi', 'xyu', 'xye', 'bl9t', 'bl9d', 'p1zd', 'sperm', 'traha',
  'trahn', 'dermo', 'ublud', 'tvary', 'mraz', 'fashist', 'nacist', 'svastik',
];

const EN_STRONG_STEMS: readonly string[] = [
  'motherfuck', 'cocksuck', 'bullshit', 'asshole', 'arsehole', 'dumbass', 'jackass', 'fatass',
  'badass', 'dickhead', 'blowjob', 'handjob', 'rimjob', 'footjob', 'prostitut', 'masturbat',
  'ejaculat', 'pedophil', 'pornhub', 'xvideos', 'onlyfans', 'threesome', 'gangbang',
  'bukkake', 'cumshot', 'buttplug', 'vibrator', 'testicle', 'scrotum', 'clitoris', 'erection',
  'swastika', 'titties', 'wetback', 'faggot', 'nigger', 'bastard', 'bollock', 'wanker',
  'biatch', 'tranny', 'retard', 'nipple', 'rectum', 'vagina', 'orgasm', 'hentai', 'incest',
  'rapist', 'nigga', 'phuck', 'pussy', 'bitch', 'whore', 'skank', 'dildo', 'penis', 'boner',
  'horny', 'hitler', 'chink', 'xnxx', 'bdsm', 'fuck', 'shit', 'cunt', 'kunt', 'twat', 'slut',
  'kike', 'nazi', 'fuk', 'fck',
];

const EN_SHORT_TOKENS: ReadonlySet<string> = new Set([
  'ass', 'arse', 'cock', 'dick', 'cum', 'fag', 'fags', 'tit', 'tits', 'boob', 'boobs',
  'sex', 'sexy', 'porn', 'xxx', 'hoe', 'hoes', 'jizz', 'clit', 'anal', 'anus', 'piss',
  'turd', 'crap', 'rape', 'pedo', 'milf', 'nsfw', 'wtf', 'stfu', 'kkk', 'hui', 'huy',
  'xui', 'xuy', 'blya', 'trah', 'chmo', 'loh', 'mofo', 'thot', 'smut', 'fcuk', 'fuq',
]);

const LATIN_TO_CYR: Readonly<Record<string, string>> = {
  a: 'а', '@': 'а', '4': 'а',
  b: 'б', '6': 'б',
  c: 'с', '$': 'с',
  d: 'д',
  e: 'е', '3': 'е',
  f: 'ф',
  g: 'г',
  h: 'х', x: 'х',
  i: 'и', '1': 'и', '!': 'и', '|': 'и',
  j: 'й',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о', '0': 'о',
  p: 'р',
  q: 'к',
  r: 'р',
  s: 'с', '5': 'с',
  t: 'т', '7': 'т',
  u: 'у', y: 'у',
  v: 'в', '8': 'в',
  w: 'в',
  z: 'з',
  '9': 'я',
};

const CYR_TO_LAT: Readonly<Record<string, string>> = {
  а: 'a', '@': 'a', '4': 'a',
  б: 'b', в: 'b', '8': 'b',
  с: 'c', к: 'k',
  д: 'd',
  е: 'e', ё: 'e', '3': 'e',
  ф: 'f',
  г: 'g',
  н: 'h', х: 'x',
  и: 'i', й: 'i', і: 'i', '1': 'i', '!': 'i', '|': 'i',
  м: 'm',
  о: 'o', '0': 'o',
  р: 'p',
  т: 't', '7': 't',
  у: 'y',
  з: 'z',
  '$': 's', '5': 's',
  п: 'p',
  л: 'l',
  я: 'a',
  '9': 'g',
};

function baseNormalize(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Mn}/gu, '')
    .replace(/ё/g, 'е');
}

function maskSafeWords(input: string, safeWords: readonly string[]): string {
  let out = input;
  for (const word of safeWords) {
    if (out.includes(word)) {
      out = out.split(word).join('#');
    }
  }
  return out;
}

function collapseRuns(input: string, maxRun: number): string {
  if (maxRun <= 1) return input.replace(/(.)\1+/g, '$1');
  return input.replace(/(.)\1{2,}/g, '$1$1');
}

function foldToCyrillic(input: string): string {
  let mapped = '';
  for (const ch of input) {
    if (ch >= 'а' && ch <= 'я') {
      mapped += ch;
    } else if (ch in LATIN_TO_CYR) {
      mapped += LATIN_TO_CYR[ch];
    } else if (ch === 'ё') {
      mapped += 'е';
    } else if (ch === ' ') {
      mapped += ' ';
    }
  }
  return mapped.replace(/й/g, 'и');
}

function foldToLatin(input: string): string {
  let mapped = '';
  for (const ch of input) {
    if (ch >= 'a' && ch <= 'z') {
      mapped += ch;
    } else if (ch in CYR_TO_LAT) {
      mapped += CYR_TO_LAT[ch];
    } else if (ch === ' ') {
      mapped += ' ';
    }
  }
  return mapped;
}

function containsAnyStem(candidates: readonly string[], stems: readonly string[]): boolean {
  for (const cand of candidates) {
    if (!cand) continue;
    for (const stem of stems) {
      if (cand.includes(stem)) return true;
    }
  }
  return false;
}

function tokenHasMatch(text: string, tokens: ReadonlySet<string>): boolean {
  const parts = text.split(/\s+/).filter(Boolean);
  for (const rawPart of parts) {
    if (tokens.has(rawPart)) return true;
    const collapsed1 = collapseRuns(rawPart, 1);
    const collapsed2 = collapseRuns(rawPart, 2);
    if (tokens.has(collapsed1) || tokens.has(collapsed2)) return true;
  }
  return false;
}

// Pre-fold stems that use 'й' -> 'и' or '9' -> 'я' consistently
const NORMALIZED_RU_STEMS: readonly string[] = RU_STRONG_STEMS.map((s) =>
  s.replace(/ё/g, 'е').replace(/й/g, 'и').replace(/9/g, 'я'),
);
const NORMALIZED_RU_TOKENS: ReadonlySet<string> = new Set(
  Array.from(RU_SHORT_TOKENS, (t) => t.replace(/ё/g, 'е').replace(/й/g, 'и')),
);
const NORMALIZED_LAT_STEMS: readonly string[] = [
  ...TRANSLIT_STRONG_STEMS,
  ...EN_STRONG_STEMS,
];

// Single-character-per-token joining detects obfuscated spacing like "х у й", "b l y a t", "f u c k"
function joinSpacedLetters(spaced: string): string {
  const parts = spaced.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return spaced;
  let out = '';
  let i = 0;
  while (i < parts.length) {
    if (parts[i].length === 1) {
      let run = '';
      while (i < parts.length && parts[i].length === 1) {
        run += parts[i];
        i += 1;
      }
      out += ` ${run}`;
    } else {
      out += ` ${parts[i]}`;
      i += 1;
    }
  }
  return out.trim();
}

export function containsProfanity(raw: unknown): boolean {
  const normalized = baseNormalize(raw);
  if (!normalized.trim()) return false;

  // Replace punctuation separators with spaces for word checks while preserving raw symbols for leetspeak
  const spacedRaw = normalized.replace(/[^a-zа-яё0-9@!$|\s]+/gi, ' ').trim();
  if (!spacedRaw) return false;

  const cyrRaw = foldToCyrillic(spacedRaw);
  const latRaw = foldToLatin(spacedRaw);

  // Word-level exact checks (catches short 2–4 char words and spaced single letters like "х у й")
  const cyrSpacedJoined = joinSpacedLetters(cyrRaw);
  const latSpacedJoined = joinSpacedLetters(latRaw);
  if (
    tokenHasMatch(cyrRaw, NORMALIZED_RU_TOKENS) ||
    tokenHasMatch(cyrSpacedJoined, NORMALIZED_RU_TOKENS) ||
    tokenHasMatch(latRaw, EN_SHORT_TOKENS) ||
    tokenHasMatch(latSpacedJoined, EN_SHORT_TOKENS)
  ) {
    return true;
  }

  // Mask innocent Scunthorpe substrings before compact substring stem checks
  const cyrMasked = maskSafeWords(cyrRaw, SAFE_RU_WORDS);
  const cyrCompact = cyrMasked.replace(/\s+/g, '');
  if (
    containsAnyStem(
      [cyrCompact, collapseRuns(cyrCompact, 2), collapseRuns(cyrCompact, 1)],
      NORMALIZED_RU_STEMS,
    )
  ) {
    return true;
  }

  const latMasked = maskSafeWords(latRaw, SAFE_EN_WORDS);
  const latCompact = latMasked.replace(/\s+/g, '');
  // Note: collapse 1-char runs safely only against stems >= 4 chars (avoids false hits like "ass" -> "as")
  const latCompact1 = collapseRuns(latCompact, 1);
  if (
    containsAnyStem([latCompact, collapseRuns(latCompact, 2)], NORMALIZED_LAT_STEMS) ||
    containsAnyStem([latCompact1], NORMALIZED_LAT_STEMS.filter((s) => s.length >= 4 && !/(.)\1/.test(s)))
  ) {
    return true;
  }

  return false;
}

export function isNameAllowed(cleanName: string): boolean {
  return Boolean(cleanName) && !containsProfanity(cleanName);
}

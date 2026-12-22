const MAX_PLAYER_NAME_LENGTH = 18;

function splitGraphemes(text: string): string[] {
  const IntlWithSegmenter = Intl as typeof Intl & {
    Segmenter?: new (locales?: string, options?: { granularity: 'grapheme' }) => {
      segment(input: string): Iterable<{ segment: string }>;
    };
  };
  if (typeof IntlWithSegmenter.Segmenter === 'function') {
    const seg = new IntlWithSegmenter.Segmenter('ru', { granularity: 'grapheme' });
    return Array.from(seg.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

// Strips control chars, bidi/invisible spoofing chars (preserving ZWJ \u200d for emojis),
// lone UTF-16 surrogates, Zalgo combining floods, and HTML/markup characters; caps by grapheme clusters
export function sanitizePlayerName(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\u200b\u200c\u200e\u200f\u2060-\u2065\ufeff]/g, '')
    .replace(/\p{Mn}{2,}/gu, '')
    .replace(/[<>"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const name = splitGraphemes(cleaned).slice(0, MAX_PLAYER_NAME_LENGTH).join('').trim();
  // Preserve emoji sequences but reject names made entirely of invisible characters.
  return /[^\s\p{Default_Ignorable_Code_Point}\p{M}\u2800]/u.test(name) ? name : '';
}

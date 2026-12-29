import { UNIT_SPELLINGS, UNITS, type Unit } from "@/constants/units";

type FoundAmount = { value: number; textAfter: string };

// Rounded amounts are fine: 0.33 matches "1/3".
const AMOUNT_TOLERANCE = 0.01;

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};
const FRACTION_WORDS: Record<string, number> = { half: 1 / 2, third: 1 / 3, quarter: 1 / 4 };

const COUNT_WORD = "\\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\\b";
const FRACTION_WORD = "\\b(?:half|third|quarter)\\b";
// "a" means 1 in "a can", but not in "half a box" or "a quarter cup".
const ARTICLE = `(?<!${FRACTION_WORD}(?:\\s+of)?\\s+)\\ban?\\b(?!\\s+${FRACTION_WORD})`;

const AMOUNT_PATTERN = new RegExp(
  [
    "(?:(?<whole>\\d+)(?:\\s+|-))?(?<fraction>\\d+/\\d+)",
    `(?:(?<wordWhole>\\d+|${COUNT_WORD})\\s+and\\s+a\\s+)?(?<wordFraction>${FRACTION_WORD})`,
    `(?<number>\\d*\\.\\d+|\\d{1,3}(?:,\\d{3})+|\\d+|${COUNT_WORD}|${ARTICLE})`,
  ].join("|"),
  "gi",
);

const STATED_SERVINGS_PATTERN = new RegExp(
  [
    `\\bserves:?\\s+(?:(?:about|around|approximately|up to)\\s+)?(?:\\d|${COUNT_WORD})`,
    "\\bservings?\\s*:\\s*\\d",
    `(?:\\d|${COUNT_WORD})\\s+servings?\\b`,
  ].join("|"),
  "i",
);
const SERVING_WORD_PATTERN = /\b(?:serves?|servings?)\b/i;

const EXCLUSION_PATTERN = new RegExp(
  [
    // "NOT soda", "without nuts". Skips "not too ripe", which describes the ingredient.
    "\\b(?:not|no|without|omit|skip|leave out|don['’]?t (?:use|add))\\s+(?!too\\b|very\\b)(?:(?!\\bbut\\b)[^,.;:!?()\\n])+",
    // "had heavy cream but i cut it". Skips "but i cut it into cubes".
    "[^,.;:!?()\\n]*(?:,\\s)?\\bbut\\s+(?:i|we)\\s+(?:cut|omit(?:ted)?|skip(?:ped)?|leave|left|drop(?:ped)?|removed?|took)\\s+(?:it|them|that)\\b(?!\\s+in(?:to)?\\b)",
  ].join("|"),
  "gi",
);

const CONNECTING_WORDS = new Set(["a", "an", "and", "of", "or", "the", "with"]);
const PLURAL_ENDINGS = ["s", "es"];

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches a unit that isn't part of a longer word, so "200g" has grams and "garlic" doesn't. */
const unitSource = (unit: Unit) => `(?<![a-z])(?:${UNIT_SPELLINGS[unit]})(?![a-z])`;
const LEADING_UNIT_PATTERN = new RegExp(`^\\s*(?:an?\\s+)?(?:${UNITS.map(unitSource).join("|")})`, "i");

/** Every place the quote appears in the text, ignoring case and whitespace differences. */
function findQuote(text: string, quote: string) {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const pattern = new RegExp(words.map(escapeRegExp).join("\\s+"), "gi");
  return [...text.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}

export const hasQuote = (text: string, quote: string) => findQuote(text, quote).length > 0;

/** Each appearance of the quote, with anything the recipe says to leave out blanked. */
export function findQuoteWithoutExclusions(text: string, quote: string): string[] {
  // Same-length blanks keep the quote positions valid.
  const kept = text.replace(EXCLUSION_PATTERN, (excluded) => " ".repeat(excluded.length));
  return findQuote(text, quote).map(({ start, end }) => kept.slice(start, end));
}

const toWords = (text: string) => text.toLowerCase().match(/\p{L}+|\p{N}+/gu) ?? [];

function isSameWord(a: string, b: string): boolean {
  if (a === b) return true;
  return PLURAL_ENDINGS.some((ending) => a + ending === b || b + ending === a);
}

/** True when every meaningful word of the phrase is in the text, in any order. */
export function hasWords(text: string, phrase: string): boolean {
  const textWords = toWords(text);
  const phraseWords = toWords(phrase).filter((word) => !CONNECTING_WORDS.has(word));
  if (phraseWords.length === 0) return false;

  return phraseWords.every((word) => textWords.some((textWord) => isSameWord(word, textWord)));
}

/** Rewrites "1½" as "1 1/2". */
const expandFractionSymbols = (text: string) =>
  text
    .replace(/[¼-¾⅐-⅞]/g, (symbol) => ` ${symbol.normalize("NFKD")}`)
    .replaceAll("⁄", "/");

function parseNumber(value: string | undefined): number {
  if (!value) return 0;
  return NUMBER_WORDS[value.toLowerCase()] ?? Number(value.replaceAll(",", ""));
}

function parseFraction(value: string): number {
  const [top, bottom] = value.split("/").map(Number);
  return top / bottom;
}

function parseAmount(groups: Record<string, string | undefined>): number {
  const { whole, fraction, wordWhole, wordFraction, number } = groups;
  if (fraction) return parseNumber(whole) + parseFraction(fraction);
  if (wordFraction) return parseNumber(wordWhole) + FRACTION_WORDS[wordFraction.toLowerCase()];
  return parseNumber(number);
}

function findAmount(text: string, amount: number): FoundAmount[] {
  const expanded = expandFractionSymbols(text);
  return [...expanded.matchAll(AMOUNT_PATTERN)]
    .map((match) => ({
      value: parseAmount(match.groups ?? {}),
      textAfter: expanded.slice(match.index + match[0].length),
    }))
    .filter(({ value }) => Math.abs(value - amount) < AMOUNT_TOLERANCE);
}

export const hasAmount = (text: string, amount: number) => findAmount(text, amount).length > 0;

export const hasUnit = (text: string, unit: Unit) => new RegExp(unitSource(unit), "i").test(text);

/** True for 200 in "200g flour", false for 2 in "2 eggs". */
export const hasUnitAfterAmount = (text: string, amount: number) =>
  findAmount(text, amount).some(({ textAfter }) => LEADING_UNIT_PATTERN.test(textAfter));

export const mentionsServing = (text: string) => SERVING_WORD_PATTERN.test(text);

/** True for "Serves 6", false for "Serve with rice". */
export const statesServings = (text: string) => STATED_SERVINGS_PATTERN.test(text);

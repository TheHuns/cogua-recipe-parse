/** Every unit a recipe may use, with the spellings that count as that unit (as regex sources). */
export const UNIT_SPELLINGS = {
  tsp: "tsps?|teaspoons?",
  tbsp: "tbsps?|tablespoons?",
  cup: "cups?",
  "fl oz": "fl\\.? ?oz|fluid ounces?",
  pint: "pints?",
  quart: "quarts?",
  ml: "mls?|millilit(?:er|re)s?",
  l: "l|lit(?:er|re)s?",
  g: "g|grams?",
  kg: "kgs?|kilograms?|kilos?",
  oz: "oz|ounces?",
  lb: "lbs?|pounds?",
  pinch: "pinch(?:es)?",
  dash: "dash(?:es)?",
  clove: "cloves?",
  can: "cans?|tins?",
  jar: "jars?",
  box: "box(?:es)?",
  package: "packages?|packets?|packs?|pkgs?",
  stick: "sticks?",
  slice: "slices?",
  bunch: "bunch(?:es)?",
  sprig: "sprigs?",
  head: "heads?",
} as const;

export type Unit = keyof typeof UNIT_SPELLINGS;

export const UNITS = Object.keys(UNIT_SPELLINGS) as [Unit, ...Unit[]];

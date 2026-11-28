/**
 * Israeli banks for the company payment-details picker.
 * `name` is what gets stored / printed on documents (free-text field in the profile);
 * `code` is the Bank of Israel bank number, shown in the list as a hint and used to pick
 * the matching branch list (src/data/il-bank-branches.json — official data.gov.il dataset
 * "סניפי בנקים פיזיים", open branches only).
 * Largest retail banks first. Banks that no longer exist (איגוד, ערבי ישראלי) are omitted;
 * a saved legacy value still works through the "other" option.
 */
export type IsraeliBank = { code: string; name: string };

export const ISRAELI_BANKS: readonly IsraeliBank[] = [
  { code: "10", name: "בנק לאומי" },
  { code: "12", name: "בנק הפועלים" },
  { code: "11", name: "בנק דיסקונט" },
  { code: "20", name: "בנק מזרחי טפחות" },
  { code: "31", name: "הבנק הבינלאומי" },
  { code: "17", name: "בנק מרכנתיל דיסקונט" },
  { code: "14", name: "בנק אוצר החייל" },
  { code: "46", name: "בנק מסד" },
  { code: "52", name: "בנק פאגי" },
  { code: "54", name: "בנק ירושלים" },
  { code: "04", name: "בנק יהב" },
  { code: "26", name: "יובנק" },
  { code: "18", name: "וואן זירו" },
  { code: "22", name: "סיטיבנק" },
  { code: "23", name: "HSBC" },
  { code: "39", name: "State Bank of India" },
];

export const isListedBank = (name: string): boolean => ISRAELI_BANKS.some((b) => b.name === name);

export const bankCodeByName = (name: string): string | undefined =>
  ISRAELI_BANKS.find((b) => b.name === name)?.code;

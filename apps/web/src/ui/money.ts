/**
 * Pure helpers for `MoneyInput`. An amount lives in integer minor units (cents, paise, yen). While you type, the
 * field keeps a "draft": digits with at most one ".", such as "1999.5". The draft is shown with grouping and read
 * back as minor units. Once you type or paste a mark, the field keeps your text and reads it as a whole. Decimals,
 * symbols and names come from `@headroom/view-model/wallet-money`, the one home for currency facts.
 */

/** The longest whole part the field accepts, so minor units stay inside a safe integer. */
const maxWholeDigits = 12;

/** The locale whose digit grouping the field uses: lakh and crore for INR, thousands for the rest. */
export function groupingLocale(currency: string): string {
  return currency === "INR" ? "en-IN" : "en-US";
}

/**
 * Read typed or pasted text as a draft. Keeps digits and the first ".", drops everything else (symbols, commas,
 * spaces, letters), cuts the fraction to `digits` places and the whole part to `maxWholeDigits`. With no decimals
 * (`digits` 0) a "." and anything after it is dropped. "1,999.50" gives "1999.50"; "$20" gives "20".
 */
export function parseDraft(text: string, digits: number): string {
  let whole = "";
  let fraction = "";
  let dot = false;
  for (const char of text) {
    if (char >= "0" && char <= "9") {
      if (dot) fraction += char;
      else whole += char;
    } else if (char === "." && !dot) {
      if (digits === 0) break;
      dot = true;
    }
  }
  whole = whole.replace(/^0+(?=\d)/, "").slice(0, maxWholeDigits);
  if (!dot) return whole;
  return `${whole === "" ? "0" : whole}.${fraction.slice(0, digits)}`;
}

/** What the field holds: a draft it groups itself, or the text exactly as typed (`typed`). */
export interface AmountEntry {
  readonly text: string;
  readonly typed: boolean;
}

/** One change of the input, as the browser reports it. */
export interface AmountEdit {
  readonly raw: string;
  readonly data: string | null;
  readonly inputType: string;
}

/**
 * Take one change. Digits and deletions keep the live grouping, whose commas are the field's own. Anything else
 * may carry your own comma, so the text stays as written until it is read.
 */
export function editAmount(entry: AmountEntry, edit: AmountEdit, digits: number): AmountEntry {
  const text = edit.raw.replace(/[^\d.,]/g, "");
  const ownMarksOnly = edit.inputType.startsWith("delete") || /^\d+$/.test(edit.data ?? "");
  const fits = (text.split(".")[1]?.length ?? 0) <= digits && !/\..*[.,]/.test(text);
  if (!entry.typed && ownMarksOnly && fits) {
    return { text: parseDraft(text, digits), typed: false };
  }
  // The commas already there are the field's own; only the mark just typed at the end is yours.
  const typedMark = !entry.typed && /^[.,]$/.test(edit.data ?? "") && /^[\d,]*\d[.,]$/.test(text);
  if (typedMark)
    return { text: text.slice(0, -1).replaceAll(",", "") + text.slice(-1), typed: true };
  return { text, typed: text !== "" };
}

/** The entry as a draft, or null when typed text is not a clear amount. */
export function entryDraft(entry: AmountEntry, digits: number): string | null {
  return entry.typed ? readAmount(entry.text, digits) : entry.text;
}

/** The entry as minor units. Null when it is empty or unclear. */
export function entryMinor(entry: AmountEntry, digits: number): number | null {
  const draft = entryDraft(entry, digits);
  return draft === null ? null : draftToMinor(draft, digits);
}

const groupedBy = (text: string, mark: string): boolean => {
  const group = `\\${mark}`;
  const thousands = `[1-9]\\d{0,2}(${group}\\d{3})+`;
  const lakhs = `[1-9]\\d?(${group}\\d{2})*${group}\\d{3}`;
  return new RegExp(`^(${thousands}|${lakhs})$`).test(text);
};

/** The whole part without its grouping marks, or null when the marks are not where grouping puts them. */
const ungroup = (text: string, mark: string): string | null => {
  if (/^\d*$/.test(text)) return text;
  return groupedBy(text, mark) ? text.replaceAll(mark, "") : null;
};

/** Split at the decimal mark, which may be "." or ",". Null when the marks could mean two amounts. */
function splitAmount(text: string, digits: number): [string | null, string] {
  const at = Math.max(text.lastIndexOf("."), text.lastIndexOf(","));
  if (at < 0) return [text, ""];
  const mark = text.charAt(at);
  const other = mark === "." ? "," : ".";
  const head = text.slice(0, at);
  const tail = text.slice(at + 1);
  if (head.includes(mark)) return [ungroup(text, mark), ""];
  if (tail.length <= digits) return [ungroup(head, other), tail];
  // A lone comma before three digits groups thousands; a lone "." there could be either, so it is refused.
  const grouping = head.includes(other) ? null : mark === "," || digits === 0;
  return [grouping ? ungroup(text, mark) : null, ""];
}

/** Read typed text strictly: "12,50" is 12.50 and "1.250,50" is 1250.50. Null when it is unclear. */
function readAmount(text: string, digits: number): string | null {
  const [whole, fraction] = splitAmount(text, digits);
  if (whole === null || whole.length > maxWholeDigits) return null;
  return parseDraft(fraction === "" ? whole : `${whole}.${fraction}`, digits);
}

/** A draft as integer minor units. Empty gives null. A missing fraction counts as zero: "12" is 1200 for USD. */
export function draftToMinor(draft: string, digits: number): number | null {
  if (draft === "") return null;
  const [whole = "", fraction = ""] = draft.split(".");
  const wholeUnits = whole === "" ? 0 : Number(whole);
  const fractionUnits =
    digits === 0 ? 0 : Number(fraction.padEnd(digits, "0").slice(0, digits) || "0");
  return wholeUnits * 10 ** digits + fractionUnits;
}

/** Minor units as a full draft with every decimal place: 199950 gives "1999.50"; 1500 for JPY gives "1500". */
export function minorToDraft(minor: number | null, digits: number): string {
  if (minor === null || !Number.isFinite(minor)) return "";
  const text = String(Math.round(Math.abs(minor))).padStart(digits + 1, "0");
  return digits === 0
    ? text
    : `${text.slice(0, text.length - digits)}.${text.slice(text.length - digits)}`;
}

/** Carry an amount between currencies with different minor units, keeping the major amount. Extra places are cut. */
export function rescaleMinor(
  minor: number | null,
  fromDigits: number,
  toDigits: number,
): number | null {
  if (minor === null) return null;
  if (toDigits >= fromDigits) return minor * 10 ** (toDigits - fromDigits);
  return Math.trunc(minor / 10 ** (fromDigits - toDigits));
}

/** A draft with digit grouping for display: "1999.5" gives "1,999.5" (en-US) or "1,999.5" / "12,34,567" (en-IN). */
export function formatDraft(draft: string, locale: string): string {
  if (draft === "") return "";
  const [whole = "", fraction] = draft.split(".");
  const grouped = new Intl.NumberFormat(locale, { useGrouping: true }).format(
    BigInt(whole === "" ? "0" : whole),
  );
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/** How many of the typed characters before the caret carry meaning: digits and the decimal point. */
export function significantBefore(text: string, caret: number, digits: number): number {
  return parseDraft(text.slice(0, caret), digits).length;
}

/** The caret position in `display` that sits after `count` digits or decimal points. */
export function caretAfter(display: string, count: number): number {
  if (count <= 0) return 0;
  let seen = 0;
  for (let index = 0; index < display.length; index++) {
    const char = display.charAt(index);
    if ((char >= "0" && char <= "9") || char === ".") seen += 1;
    if (seen === count) return index + 1;
  }
  return display.length;
}

/** The hint shown in an empty field: "0.00", or "0" for a currency without decimals. */
export function placeholderFor(digits: number): string {
  return digits === 0 ? "0" : `0.${"0".repeat(digits)}`;
}

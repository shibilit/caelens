/**
 * Turns the server's validation messages into sentences a customer can act on,
 * and says which box each one belongs to.
 *
 * The server writes "address.fullName must be longer than or equal to 2
 * characters". A person needs "Please enter your full name", beside that box.
 */

export type FieldErrors = Record<string, string>;

/** What to ask for, finishing the sentence "Please enter …". */
const ASK: Record<string, string> = {
  fullName: 'your full name',
  firstName: 'your first name',
  email: 'your email address',
  contactEmail: 'your email address',
  newEmail: 'the new email address',
  phone: 'a 10-digit mobile number',
  contactPhone: 'a 10-digit mobile number',
  line1: 'your address',
  city: 'your city',
  state: 'your state',
  postalCode: 'a 6-digit PIN code',
  password: 'your password',
  currentPassword: 'your current password',
  newPassword: 'a new password',
  orderNumber: 'your order number',
  name: 'a name',
  reason: 'a reason',
  description: 'a description',
  slug: 'a web address name',
  code: 'a code',
};

/** What to call a box when the sentence is about it rather than asking for it. */
const LABELS: Record<string, string> = {
  line1: 'Address',
  line2: 'Area',
  postalCode: 'PIN code',
  phone: 'Mobile number',
  contactPhone: 'Mobile number',
  contactEmail: 'Email',
  customerNote: 'Delivery instructions',
  slug: 'Web address name',
  sku: 'SKU',
  // The dashboard's boxes, by the words printed above them.
  categoryId: 'Category',
  basePrice: 'Price',
  compareAtPrice: 'Compare-at price',
  material: 'Fabric',
  careInstructions: 'Care',
  hexCode: 'Swatch',
  pincodePrefixes: 'PIN code prefixes',
  feePaise: 'Delivery charge',
  freeAbovePaise: 'Free above',
  minDays: 'Earliest delivery day',
  maxDays: 'Latest delivery day',
  codFeePaise: 'Cash on delivery charge',
  codMaxPaise: 'Cash on delivery limit',
  expressExtraPaise: 'Express extra',
  expressMinDays: 'Express earliest day',
  expressMaxDays: 'Express latest day',
};

/** "basePricePaise" → "Base price". */
function labelFor(key: string): string {
  if (LABELS[key]) return LABELS[key];

  const words = key
    .replace(/(Paise|Id|Ids)$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();

  return words ? words[0]!.toUpperCase() + words.slice(1) : 'This field';
}

function askFor(key: string): string {
  // Lower-cased for mid-sentence, leaving initials such as PIN as they are.
  return (
    ASK[key] ?? `the ${labelFor(key).replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())}`
  );
}

/** One server message, as a box name (where it is about one) and a sentence. */
export function explain(raw: string): { field: string | null; message: string } {
  const unknown = /^(?:[\w.]+\.)?property \S+ should not exist$/.test(raw);
  if (unknown) {
    return {
      field: null,
      message: 'Something on this form could not be sent. Please refresh the page and try again.',
    };
  }

  // "address.city must be …", or "address.Enter a …" where the sentence is custom.
  const nested = /^((?:[a-zA-Z_]\w*\.|\d+\.)+)(.*)$/.exec(raw);
  const text = nested ? nested[2]! : raw;

  const rule = /^(?:each value in )?([a-z]\w*) (must|should) (.*)$/.exec(text);
  if (!rule) return { field: fieldFromSentence(text, Boolean(nested)), message: sentence(text) };

  const [, key, verb, rest] = rule as unknown as [string, string, string, string];
  return { field: key, message: explainRule(key, `${verb} ${rest}`) };
}

function explainRule(key: string, rule: string): string {
  if (key === 'items') return 'Your bag is empty. Please add something to it first.';

  const label = labelFor(key);
  const number = /(-?\d+)/.exec(rule)?.[1];

  if (key.endsWith('Email') || key === 'email') {
    return 'Please enter a valid email address, like name@example.com.';
  }
  if (/longer than or equal to/.test(rule)) {
    return Number(number) <= 3
      ? `Please enter ${askFor(key)}.`
      : `${label} must be at least ${number} characters.`;
  }
  if (/shorter than or equal to/.test(rule)) return `${label} can be at most ${number} characters.`;
  if (/should not be empty|must be a string/.test(rule)) return `Please enter ${askFor(key)}.`;
  // Money is sent in paise, so quoting the server's figure would mislead.
  if (/must not be (less|greater) than/.test(rule)) {
    if (key.endsWith('Paise')) return `${label} is outside the allowed amount.`;
    return /less than/.test(rule)
      ? `${label} must be ${number} or more.`
      : `${label} must be ${number} or less.`;
  }
  if (/integer number|must be a number/.test(rule)) return `${label} must be a whole number.`;
  if (/URL/.test(rule)) return `${label} must be a web address starting with https://`;
  if (/ISO 8601|date/.test(rule)) return `${label} must be a date.`;
  if (/one of the following|UUID/.test(rule)) return `Please choose ${askFor(key)}.`;
  return `Please check ${label.toLowerCase()}.`;
}

/** A custom sentence names no property, so the box is read from what it says. */
function fieldFromSentence(text: string, nested: boolean): string | null {
  if (/mobile number/i.test(text)) return nested ? 'phone' : 'contactPhone';
  if (/PIN code/i.test(text)) return 'postalCode';
  if (/https:\/\//.test(text)) return 'linkUrl';
  if (/current password/i.test(text)) return 'currentPassword';
  if (/email address/i.test(text)) return 'email';
  if (/^password/i.test(text)) return 'password';
  return null;
}

function sentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return 'Please check the form and try again.';

  const capital = trimmed[0]!.toUpperCase() + trimmed.slice(1);
  if (/mobile number/i.test(capital) && /^Enter/.test(capital)) return `Please ${lower(capital)}.`;
  if (/^Enter /.test(capital)) return `Please ${lower(capital).replace(/\.$/, '')}.`;
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
}

function lower(text: string): string {
  return text[0]!.toLowerCase() + text.slice(1);
}

/** Every message from a refused request, sorted into boxes and sentences. */
export function readErrors(
  message: string | string[] | undefined,
  details?: unknown,
): { fields: FieldErrors; message: string | undefined } {
  const listed = (details as { _errors?: unknown } | undefined)?._errors;
  const raw = Array.isArray(listed)
    ? listed.map(String)
    : Array.isArray(message)
      ? message
      : message
        ? [message]
        : [];

  // A single sentence the server wrote for a person is shown as it is.
  if (!Array.isArray(listed) && !Array.isArray(message)) return { fields: {}, message };

  const fields: FieldErrors = {};
  const lines: string[] = [];

  for (const entry of raw) {
    const { field, message: line } = explain(entry);
    // The first complaint about a box is the one that explains it.
    if (field && fields[field]) continue;
    if (field) fields[field] = line;
    if (!lines.includes(line)) lines.push(line);
  }

  return { fields, message: lines.join('\n') };
}

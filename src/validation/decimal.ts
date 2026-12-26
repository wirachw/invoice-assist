/**
 * Exact fixed-point decimal arithmetic using BigInt.
 * Internal scale = 6 decimal places (1 unit = 1_000_000n) to eliminate
 * IEEE-754 floating-point errors when verifying currency, tax, discount, and quantities.
 */

const SCALE_DIGITS = 6;
const SCALE_FACTOR = 10n ** BigInt(SCALE_DIGITS);
const ZERO = 0n;

const DECIMAL_REGEX = /^[+-]?\d+(?:\.\d+)?$/;

export function isValidDecimalString(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return DECIMAL_REGEX.test(trimmed);
}

/**
 * Parse a strict decimal string into scaled BigInt (scale 6).
 * Throws if invalid or has more than 6 fractional digits.
 */
export function parseDecimal(value: string): bigint {
  const trimmed = value.trim();
  if (!DECIMAL_REGEX.test(trimmed)) {
    throw new Error(`Invalid decimal value: "${value}"`);
  }
  const negative = trimmed.startsWith('-');
  const unsigned = trimmed.replace(/^[+-]/, '');
  const [intPart, fracPart = ''] = unsigned.split('.');
  if (fracPart.length > SCALE_DIGITS) {
    throw new Error(`Too many decimal places (max ${SCALE_DIGITS}): "${value}"`);
  }
  const paddedFrac = fracPart.padEnd(SCALE_DIGITS, '0');
  const raw = BigInt(intPart) * SCALE_FACTOR + BigInt(paddedFrac);
  return negative ? -raw : raw;
}

export function tryParseDecimal(value: string): bigint | null {
  try {
    return parseDecimal(value);
  } catch {
    return null;
  }
}

export function addDec(a: bigint, b: bigint): bigint {
  return a + b;
}

export function subDec(a: bigint, b: bigint): bigint {
  return a - b;
}

/**
 * Multiply two scale-6 BigInts and round HALF_UP back to scale-6.
 */
export function mulDec(a: bigint, b: bigint): bigint {
  const prod = a * b;
  const negative = prod < ZERO;
  const absProd = negative ? -prod : prod;
  const quotient = absProd / SCALE_FACTOR;
  const remainder = absProd % SCALE_FACTOR;
  const rounded = remainder * 2n >= SCALE_FACTOR ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

/**
 * Round a scale-6 BigInt to `targetScale` decimals (e.g. 2 for THB satang) using HALF_UP.
 */
export function roundHalfUp(value: bigint, targetScale = 2): bigint {
  if (targetScale < 0 || targetScale > SCALE_DIGITS) {
    throw new Error(`Unsupported target scale: ${targetScale}`);
  }
  if (targetScale === SCALE_DIGITS) return value;
  const step = 10n ** BigInt(SCALE_DIGITS - targetScale);
  const negative = value < ZERO;
  const absVal = negative ? -value : value;
  const q = absVal / step;
  const r = absVal % step;
  const roundedUnits = r * 2n >= step ? q + 1n : q;
  const result = roundedUnits * step;
  return negative ? -result : result;
}

export function absDec(value: bigint): bigint {
  return value < ZERO ? -value : value;
}

export function minDec(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

/**
 * Format scaled BigInt as a plain decimal string (no commas).
 */
export function formatDecimal(value: bigint, decimals = 2): string {
  const rounded = roundHalfUp(value, decimals);
  const negative = rounded < ZERO;
  const absVal = negative ? -rounded : rounded;
  const intPart = absVal / SCALE_FACTOR;
  const fracRaw = (absVal % SCALE_FACTOR).toString().padStart(SCALE_DIGITS, '0');
  const fracPart = decimals > 0 ? fracRaw.slice(0, decimals) : '';
  const sign = negative && absVal !== ZERO ? '-' : '';
  return decimals > 0 ? `${sign}${intPart.toString()}.${fracPart}` : `${sign}${intPart.toString()}`;
}

/**
 * Format scaled BigInt as smart quantity string (strips trailing zeros when integer).
 */
export function formatQty(value: bigint): string {
  const raw = formatDecimal(value, 4);
  if (raw.includes('.')) {
    return raw.replace(/\.?0+$/, '');
  }
  return raw;
}

/**
 * Format THB display string with thousand separators.
 */
export function formatMoneyTHB(value: string | bigint | null | undefined): string {
  if (value === null || value === undefined || value === '') return '-';
  const parsed = typeof value === 'bigint' ? value : tryParseDecimal(value);
  if (parsed === null) return String(value);
  const plain = formatDecimal(parsed, 2);
  const negative = plain.startsWith('-');
  const unsigned = negative ? plain.slice(1) : plain;
  const [intPart, fracPart] = unsigned.split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${withCommas}.${fracPart}`;
}

export const ZERO_DEC = ZERO;

export interface CurrencyConfig {
  code: string;
  symbol: string;
  name: string;
  locale: string;
  minorDigits: number;
  rateToINR: number;
}

export const SUPPORTED_CURRENCIES: Record<string, CurrencyConfig> = {
  INR: {
    code: "INR",
    symbol: "₹",
    name: "Indian Rupee",
    locale: "en-IN",
    minorDigits: 2,
    rateToINR: 1,
  },
  USD: {
    code: "USD",
    symbol: "$",
    name: "US Dollar",
    locale: "en-US",
    minorDigits: 2,
    rateToINR: 84.5,
  },
  EUR: {
    code: "EUR",
    symbol: "€",
    name: "Euro",
    locale: "en-IE",
    minorDigits: 2,
    rateToINR: 91.2,
  },
  GBP: {
    code: "GBP",
    symbol: "£",
    name: "British Pound",
    locale: "en-GB",
    minorDigits: 2,
    rateToINR: 107.4,
  },
  AED: {
    code: "AED",
    symbol: "د.إ",
    name: "UAE Dirham",
    locale: "en-AE",
    minorDigits: 2,
    rateToINR: 23.0,
  },
  SGD: {
    code: "SGD",
    symbol: "S$",
    name: "Singapore Dollar",
    locale: "en-SG",
    minorDigits: 2,
    rateToINR: 63.1,
  },
  CAD: {
    code: "CAD",
    symbol: "C$",
    name: "Canadian Dollar",
    locale: "en-CA",
    minorDigits: 2,
    rateToINR: 60.4,
  },
  AUD: {
    code: "AUD",
    symbol: "A$",
    name: "Australian Dollar",
    locale: "en-AU",
    minorDigits: 2,
    rateToINR: 55.2,
  },
  JPY: {
    code: "JPY",
    symbol: "¥",
    name: "Japanese Yen",
    locale: "ja-JP",
    minorDigits: 0,
    rateToINR: 0.56,
  },
};

export const CURRENCY_LIST = Object.values(SUPPORTED_CURRENCIES);

export function getCurrencyConfig(code?: string): CurrencyConfig {
  if (!code) return SUPPORTED_CURRENCIES.INR;
  return SUPPORTED_CURRENCIES[code.toUpperCase()] ?? SUPPORTED_CURRENCIES.INR;
}

/**
 * Converts a major decimal number or numeric string into safe integer minor units (e.g. 1850.50 -> 185050).
 */
export function toMinorUnits(amountMajor: number | string, currencyCode = "INR"): number {
  const cfg = getCurrencyConfig(currencyCode);
  const factor = Math.pow(10, cfg.minorDigits);
  const numeric = typeof amountMajor === "string" ? parseFloat(amountMajor) : amountMajor;
  if (!Number.isFinite(numeric)) return 0;
  return Math.round(numeric * factor);
}

/**
 * Converts integer minor units back to major decimal representation for inputs/calculations.
 */
export function fromMinorUnits(amountMinor: number, currencyCode = "INR"): number {
  const cfg = getCurrencyConfig(currencyCode);
  const factor = Math.pow(10, cfg.minorDigits);
  return amountMinor / factor;
}

/**
 * Formats integer minor units into a clean localized currency string.
 */
export function formatCurrency(
  amountMinor: number,
  currencyCode = "INR",
  options?: { compact?: boolean; showSign?: boolean }
): string {
  const cfg = getCurrencyConfig(currencyCode);
  const major = fromMinorUnits(amountMinor, cfg.code);
  const absMajor = Math.abs(major);

  const formatted = new Intl.NumberFormat(cfg.locale, {
    style: "currency",
    currency: cfg.code,
    minimumFractionDigits: options?.compact ? 0 : cfg.minorDigits === 0 ? 0 : absMajor % 1 === 0 ? 0 : 2,
    maximumFractionDigits: cfg.minorDigits,
    notation: options?.compact ? "compact" : "standard",
  }).format(absMajor);

  if (amountMinor < 0) {
    return `-${formatted}`;
  }
  if (options?.showSign && amountMinor > 0) {
    return `+${formatted}`;
  }
  return formatted;
}

/**
 * Computes explicit exchange rate between two supported currencies.
 */
export function getExchangeRate(fromCurrency: string, toCurrency: string): number {
  if (fromCurrency.toUpperCase() === toCurrency.toUpperCase()) return 1;
  const fromCfg = getCurrencyConfig(fromCurrency);
  const toCfg = getCurrencyConfig(toCurrency);
  return Number((fromCfg.rateToINR / toCfg.rateToINR).toFixed(6));
}

/**
 * Converts minor units from one currency to another accurately respecting differing minor digits.
 */
export function convertMinorUnits(
  amountMinor: number,
  fromCurrency: string,
  toCurrency: string,
  explicitRate?: number
): { convertedMinor: number; rate: number } {
  const fromCfg = getCurrencyConfig(fromCurrency);
  const toCfg = getCurrencyConfig(toCurrency);
  if (fromCfg.code === toCfg.code) {
    return { convertedMinor: amountMinor, rate: 1 };
  }
  const rate = explicitRate && explicitRate > 0 ? explicitRate : getExchangeRate(fromCfg.code, toCfg.code);
  const majorFrom = fromMinorUnits(amountMinor, fromCfg.code);
  const majorTo = majorFrom * rate;
  return {
    convertedMinor: toMinorUnits(majorTo, toCfg.code),
    rate,
  };
}

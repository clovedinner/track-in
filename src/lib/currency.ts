import { ZERO_DECIMAL_CURRENCIES } from "@/lib/providers/meta-capi";

const integerFormatter = new Intl.NumberFormat("en-US");

function fractionDigitsForCurrency(code: string): number {
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  try {
    const resolved = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    }).resolvedOptions().maximumFractionDigits;
    return typeof resolved === "number" && Number.isInteger(resolved) && resolved >= 0 ? resolved : 2;
  } catch {
    return 2;
  }
}

function toBigInt(valueMinor: string | number | bigint): bigint | null {
  if (typeof valueMinor === "bigint") return valueMinor;
  if (typeof valueMinor === "number") {
    if (!Number.isFinite(valueMinor)) return null;
    return BigInt(Math.trunc(valueMinor));
  }
  const trimmed = valueMinor.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

export function formatMinorCurrency(valueMinor: string | number | bigint, currency: string): string {
  const code = currency.trim().toUpperCase();
  const amount = toBigInt(valueMinor);
  if (amount === null) {
    return code ? `${String(valueMinor)} ${code}` : String(valueMinor);
  }

  const negative = amount < BigInt(0);
  const absAmount = negative ? -amount : amount;
  const digits = fractionDigitsForCurrency(code);
  const sign = negative ? "-" : "";

  let formatted: string;
  if (digits === 0) {
    formatted = `${sign}${integerFormatter.format(absAmount)}`;
  } else {
    const divisor = BigInt(10) ** BigInt(digits);
    const whole = absAmount / divisor;
    const fraction = (absAmount % divisor).toString().padStart(digits, "0");
    formatted = `${sign}${integerFormatter.format(whole)}.${fraction}`;
  }

  return code ? `${formatted} ${code}` : formatted;
}

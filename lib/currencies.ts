export interface CurrencyOption {
  value: string;
  label: string;
}

const currencyNames = new Intl.DisplayNames(["en"], { type: "currency" });
const currencyCodes =
  typeof Intl.supportedValuesOf === "function"
    ? Intl.supportedValuesOf("currency")
    : ["AUD", "CAD", "CHF", "EUR", "GBP", "INR", "JPY", "NZD", "USD"];

export const currencyOptions: CurrencyOption[] = currencyCodes
  .map((code) => ({
    value: code,
    label: `${currencyNames.of(code) ?? code} (${code})`,
  }))
  .sort((left, right) => left.label.localeCompare(right.label));

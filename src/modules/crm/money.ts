/** Euro amount from cents, Italian format with thousands grouping. */
export const euro = (cents: number) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    useGrouping: "always",
  }).format(cents / 100);

export function hours(minutes: number) {
  const whole = Math.floor(minutes / 60),
    rest = minutes % 60;
  return whole
    ? `${whole} h${rest ? ` ${rest} min` : ""}`
    : minutes
      ? `${rest} min`
      : "0 h";
}
export const units = (quantity: number, unit: "minutes" | "lessons") =>
  unit === "minutes"
    ? hours(quantity)
    : `${quantity} ${quantity === 1 ? "lezione" : "lezioni"}`;

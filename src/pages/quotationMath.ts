export type QuoteLine = { quantity: number; rate: number; discountPct: number; gstPct: number };

export function calculateQuotation(lines: QuoteLine[], discount: number, freight: number) {
  const roundPaise = (value: number) => Math.round(value * 100);
  const lineAmounts = lines.map((line) => {
    const base = roundPaise(line.quantity * line.rate);
    return Math.round(base * (1 - line.discountPct / 100));
  });
  const subtotalPaise = lineAmounts.reduce((sum, amount) => sum + amount, 0);
  const taxablePaise = Math.max(0, subtotalPaise - roundPaise(discount));
  const taxPaise = lines.reduce((sum, line, index) => {
    const share = subtotalPaise ? lineAmounts[index] / subtotalPaise : 0;
    return sum + Math.round(taxablePaise * share * line.gstPct / 100);
  }, 0);
  const totalPaise = taxablePaise + taxPaise + roundPaise(freight);
  return { lineAmounts: lineAmounts.map((value) => value / 100), subtotal: subtotalPaise / 100, taxable: taxablePaise / 100, tax: taxPaise / 100, grandTotal: totalPaise / 100 };
}

const ones = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function underThousand(value: number): string {
  const words: string[] = [];
  if (value >= 100) words.push(`${ones[Math.floor(value / 100)]} Hundred`);
  const rest = value % 100;
  if (rest >= 20) words.push(`${tens[Math.floor(rest / 10)]}${rest % 10 ? ` ${ones[rest % 10]}` : ""}`);
  else if (rest) words.push(ones[rest]);
  return words.join(" ");
}
export function amountInWords(amount: number): string {
  let value = Math.round(amount);
  if (!value) return "Rupees Zero Only";
  const parts: string[] = [];
  for (const [unit, divisor] of [["Crore", 10000000], ["Lakh", 100000], ["Thousand", 1000], ["", 1]] as const) {
    const chunk = Math.floor(value / divisor);
    if (chunk) parts.push(`${underThousand(chunk)}${unit ? ` ${unit}` : ""}`);
    value %= divisor;
  }
  return `Rupees ${parts.join(" ")} Only`;
}

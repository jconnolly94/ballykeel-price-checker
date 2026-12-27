const percent = new Intl.NumberFormat("en-IE", { style: "percent", maximumFractionDigits: 2 });

export function priceChange(currentCents: number, proposedCents: number) {
  if (proposedCents === currentCents) return "Unchanged";
  if (currentCents === 0) return "From €0.00";

  const increase = proposedCents > currentCents;
  const amount = percent.format(Math.abs(proposedCents - currentCents) / currentCents);
  if (amount === "0%") return increase ? "Up <0.01%" : "Down <0.01%";
  return (increase ? "+" : "−") + amount;
}

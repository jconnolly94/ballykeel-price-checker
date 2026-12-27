import { expect, it } from "vitest";
import { priceChange } from "../src/app/staff/price-change";

it.each([
  [11200, 1120, "−90%"],
  [800, 900, "+12.5%"],
  [995, 0, "−100%"],
  [0, 995, "From €0.00"],
  [0, 0, "Unchanged"],
  [995, 995, "Unchanged"],
  [50000, 49999, "Down <0.01%"],
] as const)("shows the price change from %i to %i cents as %s", (current, proposed, label) => {
  expect(priceChange(current, proposed)).toBe(label);
});

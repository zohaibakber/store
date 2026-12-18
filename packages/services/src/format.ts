import { moneyToRupees } from "@store/contracts";

const rupees = new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR" });
const rupeesWithFraction = new Intl.NumberFormat("en-PK", {
  style: "currency",
  currency: "PKR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const counts = new Intl.NumberFormat("en-PK");

export const formatCount = (count: number) => counts.format(count);

export const formatPrice = (amount: number | null) => {
  if (amount === null) return "—";
  return (amount % 100 === 0 ? rupees : rupeesWithFraction).format(moneyToRupees(amount));
};

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();

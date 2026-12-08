import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge Tailwind CSS class names safely without conflicting utilities. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format an integer or float count with locale grouping. */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

/** Format a USD cost value with appropriate precision for small token costs. */
export function formatUsd(amount: number): string {
  if (amount === 0) return "$0.00";
  if (Math.abs(amount) < 0.01) {
    return `$${amount.toFixed(5)}`;
  }
  return `$${amount.toFixed(4)}`;
}

/** Format a percentage ratio (0..1 or 0..100) cleanly. */
export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

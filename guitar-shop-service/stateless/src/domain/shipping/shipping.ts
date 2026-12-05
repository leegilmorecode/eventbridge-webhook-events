export const productCategories = [
  'guitar',
  'amplifier',
  'pedal',
  'accessory',
] as const;

export type ProductCategory = (typeof productCategories)[number];

export const shippingMethods = [
  'STANDARD',
  'TRACKED',
  'INSURED_COURIER',
  'INTERNATIONAL_COURIER',
] as const;

export type ShippingMethod = (typeof shippingMethods)[number];

// we ship from the uk
export const homeCountry = 'GB';

// orders of £1,000 or more go by insured courier
export const insuredCourierThresholdPence = 100_000;

// guitars and amplifiers are big and fragile, so they are always tracked
const trackedCategories: readonly ProductCategory[] = ['guitar', 'amplifier'];

interface ShippableOrder {
  totalPence: number;
  shippingCountry: string;
  items: { category: ProductCategory }[];
}

/**
 * Decides how the warehouse ships an order.
 */
export function getShippingMethod({
  totalPence,
  shippingCountry,
  items,
}: ShippableOrder): ShippingMethod {
  if (shippingCountry !== homeCountry) return 'INTERNATIONAL_COURIER';

  if (totalPence >= insuredCourierThresholdPence) return 'INSURED_COURIER';

  if (items.some(({ category }) => trackedCategories.includes(category))) {
    return 'TRACKED';
  }

  return 'STANDARD';
}

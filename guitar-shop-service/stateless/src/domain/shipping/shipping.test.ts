import { describe, expect, it } from 'vitest';
import { getShippingMethod } from './shipping';

const pedal = { category: 'pedal' as const };
const guitar = { category: 'guitar' as const };
const amplifier = { category: 'amplifier' as const };

describe('getShippingMethod', () => {
  it('ships orders outside the uk by international courier', () => {
    expect(
      getShippingMethod({
        totalPence: 129_900,
        shippingCountry: 'IE',
        items: [guitar],
      }),
    ).toBe('INTERNATIONAL_COURIER');
  });

  it.each([
    [99_999, 'TRACKED'],
    [100_000, 'INSURED_COURIER'],
    [249_900, 'INSURED_COURIER'],
  ])('ships a uk guitar order of %s pence as %s', (totalPence, expected) => {
    expect(
      getShippingMethod({ totalPence, shippingCountry: 'GB', items: [guitar] }),
    ).toBe(expected);
  });

  it('tracks amplifiers', () => {
    expect(
      getShippingMethod({
        totalPence: 45_000,
        shippingCountry: 'GB',
        items: [pedal, amplifier],
      }),
    ).toBe('TRACKED');
  });

  it('ships small uk orders as standard', () => {
    expect(
      getShippingMethod({
        totalPence: 8_999,
        shippingCountry: 'GB',
        items: [pedal],
      }),
    ).toBe('STANDARD');
  });
});

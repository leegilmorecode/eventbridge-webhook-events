import { randomBytes } from 'node:crypto';

// sample webhook bodies from our ecommerce platform, in the standard webhooks payload
// shape: { type, timestamp, data }. subscribers filter on these fields (i.e. type)

const shortId = (prefix: string): string =>
  `${prefix}_${randomBytes(6).toString('hex')}`;

export function orderCreatedWebhook() {
  return {
    type: 'order.created',
    timestamp: new Date().toISOString(),
    data: {
      orderId: shortId('ord'),
      customerId: 'cus_lee',
      currency: 'GBP',
      totalPence: 134_800,
      shippingCountry: 'GB',
      items: [
        {
          sku: 'GG-SB-CHERRY',
          name: 'Gilmore Sunburst Electric (Cherry)',
          category: 'guitar',
          quantity: 1,
          unitPricePence: 129_900,
        },
        {
          sku: 'GG-STRINGS-10',
          name: 'Nickel Strings 10-46',
          category: 'accessory',
          quantity: 7,
          unitPricePence: 700,
        },
      ],
    },
  };
}

export function orderRefundedWebhook(orderId: string) {
  return {
    type: 'order.refunded',
    timestamp: new Date().toISOString(),
    data: {
      orderId,
      refundId: shortId('ref'),
      currency: 'GBP',
      amountPence: 4_900,
      reason: 'customer_request',
    },
  };
}

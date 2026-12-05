import { shippingMethods } from '@domain/shipping';
import { z } from 'zod';

export const fulfilmentStatuses = ['AWAITING_PICK'] as const;

// the fulfilment entity as it is stored in dynamodb (one per order)
export const fulfilmentSchema = z.strictObject({
  pk: z.string().startsWith('ORDER#'),
  sk: z.literal('FULFILMENT'),
  orderId: z.string().min(1).max(64),
  // the webhook-id of the order.created webhook, so we can trace a fulfilment back to it
  webhookId: z.string().min(1),
  status: z.enum(fulfilmentStatuses),
  shippingMethod: z.enum(shippingMethods),
  shippingCountry: z.string().length(2),
  itemCount: z.int().positive(),
  totalPence: z.int().positive(),
  currency: z.literal('GBP'),
  orderedAt: z.iso.datetime(),
  created: z.iso.datetime(),
});

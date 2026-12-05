import { productCategories } from '@domain/shipping';
import { z } from 'zod';

export const orderItemSchema = z.object({
  sku: z.string().min(1).max(64),
  name: z.string().min(1).max(256),
  category: z.enum(productCategories),
  quantity: z.int().min(1),
  unitPricePence: z.int().positive(),
});

// the order.created webhook body our ecommerce platform sends, in the standard webhooks
// payload shape ({ type, timestamp, data }). these are z.object rather than z.strictObject
// as the platform can add fields at any time, and that mustn't break fulfilment
export const orderCreatedWebhookSchema = z.object({
  type: z.literal('order.created'),
  timestamp: z.iso.datetime(),
  data: z.object({
    orderId: z.string().min(1).max(64),
    customerId: z.string().min(1).max(64),
    currency: z.literal('GBP'),
    totalPence: z.int().positive(),
    shippingCountry: z.string().length(2),
    items: z.array(orderItemSchema).min(1),
  }),
});

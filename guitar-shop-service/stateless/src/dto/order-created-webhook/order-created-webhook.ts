import type { orderCreatedWebhookSchema } from '@schemas/order-created-webhook';
import type { z } from 'zod';

export type OrderCreatedWebhook = z.infer<typeof orderCreatedWebhookSchema>;

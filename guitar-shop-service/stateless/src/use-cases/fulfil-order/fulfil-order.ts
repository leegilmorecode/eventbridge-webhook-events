import { putItemIfNotExists } from '@adapters/secondary/dynamodb-adapter';
import { config } from '@config';
import { getShippingMethod } from '@domain/shipping';
import type { Fulfilment } from '@dto/fulfilment';
import type { OrderCreatedWebhook } from '@dto/order-created-webhook';
import { fulfilmentSchema } from '@schemas/fulfilment';
import { getISOString, logger, validate } from '@shared';

const tableName = config.get('tableName');

export interface FulfilOrderResult {
  fulfilment: Fulfilment;
  // true when we had already fulfilled the order (so nothing was written)
  alreadyFulfilled: boolean;
}

export async function fulfilOrderUseCase(
  webhookId: string,
  webhook: OrderCreatedWebhook,
): Promise<FulfilOrderResult> {
  const { data: order } = webhook;

  const shippingMethod = getShippingMethod(order);
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  const fulfilment: Fulfilment = validate(fulfilmentSchema, {
    pk: `ORDER#${order.orderId}`,
    sk: 'FULFILMENT',
    orderId: order.orderId,
    webhookId,
    status: 'AWAITING_PICK',
    shippingMethod,
    shippingCountry: order.shippingCountry,
    itemCount,
    totalPence: order.totalPence,
    currency: order.currency,
    orderedAt: webhook.timestamp,
    created: getISOString(),
  });

  // eventbridge drops duplicate webhooks for 5 minutes, but delivery to a subscriber is
  // at least once (and the platform can resend the order later), so the write is
  // conditional: we only ever fulfil an order once
  const created = await putItemIfNotExists(tableName, fulfilment);

  if (!created) {
    logger.info('order already fulfilled', { orderId: order.orderId });
    return { fulfilment, alreadyFulfilled: true };
  }

  // the business summary of the fulfilment. no customerId, as we keep personal data
  // out of the logs
  logger.info('order fulfilled', {
    orderId: order.orderId,
    shippingMethod,
    shippingCountry: order.shippingCountry,
    totalPence: order.totalPence,
    currency: order.currency,
    itemCount,
    skus: order.items.map(({ sku }) => sku),
  });

  return { fulfilment, alreadyFulfilled: false };
}

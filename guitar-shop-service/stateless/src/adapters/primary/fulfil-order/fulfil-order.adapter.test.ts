import type { Context } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// we mock the secondary (dynamodb) adapter only, so everything else is the real handler
vi.mock('@adapters/secondary/dynamodb-adapter', () => ({
  putItemIfNotExists: vi.fn(async () => true),
}));

import { putItemIfNotExists } from '@adapters/secondary/dynamodb-adapter';
import { handler } from './fulfil-order.adapter';

const context = { awsRequestId: 'request-123' } as Context;

const orderCreatedWebhook = {
  type: 'order.created',
  timestamp: '2026-12-04T09:00:00.000Z',
  data: {
    orderId: 'ord_8f2k1m',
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

// the event the fulfilment subscriber delivers (with the WITH_METADATA transformer)
const subscriberEvent = (data: unknown = orderCreatedWebhook) => ({
  Data: data,
  Metadata: { 'webhook-id': 'msg_2b1c9d7e' },
  SystemMetadata: {
    ContentType: 'application/json',
    'aws:EventId': 'a1b2c3d4-5678-90ab-cdef-EXAMPLE11111',
    'aws:DeliveryType': 'LIVE',
  },
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('fulfil order handler', () => {
  it('records a fulfilment for a new order', async () => {
    await handler(subscriberEvent(), context);

    expect(putItemIfNotExists).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        pk: 'ORDER#ord_8f2k1m',
        sk: 'FULFILMENT',
        orderId: 'ord_8f2k1m',
        webhookId: 'msg_2b1c9d7e',
        status: 'AWAITING_PICK',
        shippingMethod: 'INSURED_COURIER',
        itemCount: 8,
        totalPence: 134_800,
        orderedAt: '2026-12-04T09:00:00.000Z',
      }),
    );
  });

  it('never writes personal data to the fulfilment record', async () => {
    await handler(subscriberEvent(), context);

    const [, item] = vi.mocked(putItemIfNotExists).mock.calls[0];
    expect(item).not.toHaveProperty('customerId');
  });

  it('accepts the webhook body as a json string', async () => {
    await handler(
      subscriberEvent(JSON.stringify(orderCreatedWebhook)),
      context,
    );

    expect(putItemIfNotExists).toHaveBeenCalledOnce();
  });

  it('ignores fields the platform adds to the webhook', async () => {
    await handler(
      subscriberEvent({
        ...orderCreatedWebhook,
        data: { ...orderCreatedWebhook.data, giftWrap: true },
      }),
      context,
    );

    expect(putItemIfNotExists).toHaveBeenCalledOnce();
  });

  it('succeeds without writing when the order was already fulfilled', async () => {
    vi.mocked(putItemIfNotExists).mockResolvedValueOnce(false);

    await expect(handler(subscriberEvent(), context)).resolves.toBeUndefined();
  });

  it.each([
    ['a refund webhook', { ...orderCreatedWebhook, type: 'order.refunded' }],
    [
      'an order with no items',
      {
        ...orderCreatedWebhook,
        data: { ...orderCreatedWebhook.data, items: [] },
      },
    ],
    [
      'an unknown product category',
      {
        ...orderCreatedWebhook,
        data: {
          ...orderCreatedWebhook.data,
          items: [{ ...orderCreatedWebhook.data.items[0], category: 'drums' }],
        },
      },
    ],
    ['a body that is not json', '{oops'],
  ])('throws for %s, so eventbridge retries it', async (_, data) => {
    await expect(handler(subscriberEvent(data), context)).rejects.toThrow();

    expect(putItemIfNotExists).not.toHaveBeenCalled();
  });

  it('throws when the webhook-id was not copied into the metadata', async () => {
    await expect(
      handler({ ...subscriberEvent(), Metadata: {} }, context),
    ).rejects.toThrow();

    expect(putItemIfNotExists).not.toHaveBeenCalled();
  });

  it('throws when dynamodb fails, so eventbridge retries it', async () => {
    vi.mocked(putItemIfNotExists).mockRejectedValueOnce(new Error('boom'));

    await expect(handler(subscriberEvent(), context)).rejects.toThrow('boom');
  });
});

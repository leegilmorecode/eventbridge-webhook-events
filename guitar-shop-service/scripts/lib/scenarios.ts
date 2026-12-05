import { randomBytes } from 'node:crypto';

import { orderCreatedWebhook, orderRefundedWebhook } from './sample-webhooks';
import {
  createWebhookHeaders,
  newWebhookId,
  nowInSeconds,
} from './standard-webhooks';

interface WebhookRequest {
  headers: Record<string, string>;
  body: string;
}

export interface Scenario {
  name: string;
  expectedStatus: number;
  // built when the scenario runs, so each timestamp is fresh
  request: () => WebhookRequest;
}

export interface Scenarios {
  scenarios: Scenario[];
  orderId: string;
  orderWebhookId: string;
  refundWebhookId: string;
}

/**
 * The webhooks we send to the eventbridge webhook url, and the status code we expect
 * for each: valid ones get a 200, and eventbridge rejects the rest before they ever
 * reach the bus (403 for authentication failures, 400 for a malformed request).
 */
export function buildScenarios(secret: string): Scenarios {
  const order = orderCreatedWebhook();
  const orderBody = JSON.stringify(order);
  const orderWebhookId = newWebhookId();

  const refundBody = JSON.stringify(orderRefundedWebhook(order.data.orderId));
  const refundWebhookId = newWebhookId();

  const signed = ({
    webhookId = newWebhookId(),
    body = orderBody,
    timestamp = nowInSeconds(),
    signingSecret = secret,
  }: {
    webhookId?: string;
    body?: string;
    timestamp?: number;
    signingSecret?: string;
  } = {}): WebhookRequest => ({
    headers: {
      'content-type': 'application/json',
      ...createWebhookHeaders({
        secret: signingSecret,
        webhookId,
        timestamp,
        body,
      }),
    },
    body,
  });

  const scenarios: Scenario[] = [
    {
      name: 'order.created',
      expectedStatus: 200,
      request: () => signed({ webhookId: orderWebhookId }),
    },
    {
      name: 'order.refunded',
      expectedStatus: 200,
      request: () => signed({ webhookId: refundWebhookId, body: refundBody }),
    },
    {
      // the same webhook-id and body (with a fresh timestamp and signature), as when the
      // platform retries. eventbridge accepts it but drops it as a duplicate
      name: 'order.created resent (dropped as a duplicate)',
      expectedStatus: 200,
      request: () => signed({ webhookId: orderWebhookId }),
    },
    {
      // signed for the original body, but the total has been changed in transit
      name: 'tampered body',
      expectedStatus: 403,
      request: () => {
        const request = signed();
        const tampered = { ...order, data: { ...order.data, totalPence: 1 } };
        return { ...request, body: JSON.stringify(tampered) };
      },
    },
    {
      name: 'expired timestamp (10 minutes old)',
      expectedStatus: 403,
      request: () => signed({ timestamp: nowInSeconds() - 600 }),
    },
    {
      name: 'signed with the wrong secret',
      expectedStatus: 403,
      request: () =>
        signed({ signingSecret: randomBytes(32).toString('base64') }),
    },
    {
      name: 'no signature header',
      expectedStatus: 403,
      request: () => {
        const { 'webhook-signature': _, ...headers } = signed().headers;
        return { headers, body: orderBody };
      },
    },
    {
      name: 'invalid json body',
      expectedStatus: 400,
      request: () => signed({ body: '{"type":"order.created",' }),
    },
  ];

  return {
    scenarios,
    orderId: order.data.orderId,
    orderWebhookId,
    refundWebhookId,
  };
}

/**
 * Sends a scenario's request to the webhook url, returning the status code.
 */
export async function runScenario(
  webhookUrl: string,
  scenario: Scenario,
): Promise<number> {
  const { headers, body } = scenario.request();
  const response = await fetch(webhookUrl, { method: 'POST', headers, body });
  return response.status;
}

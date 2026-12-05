import { createHmac, randomUUID } from 'node:crypto';

// how our ecommerce platform signs its webhooks, as per the standard webhooks spec
// (https://www.standardwebhooks.com). this is the sender's side of the contract that
// eventbridge verifies, so we don't need any of this code in our own service

/**
 * Signs '<webhook-id>.<webhook-timestamp>.<body>' with hmac-sha256, returning the
 * webhook-signature header value ('v1,<base64 signature>').
 *
 * The secret is base64, optionally prefixed with whsec_.
 */
export function sign(
  secret: string,
  webhookId: string,
  timestamp: number,
  body: string,
): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signature = createHmac('sha256', key)
    .update(`${webhookId}.${timestamp}.${body}`)
    .digest('base64');

  return `v1,${signature}`;
}

/**
 * Returns the three standard webhooks headers for a request.
 */
export function createWebhookHeaders({
  secret,
  webhookId,
  timestamp,
  body,
}: {
  secret: string;
  webhookId: string;
  timestamp: number;
  body: string;
}): Record<string, string> {
  return {
    'webhook-id': webhookId,
    'webhook-timestamp': String(timestamp),
    'webhook-signature': sign(secret, webhookId, timestamp, body),
  };
}

// a unique id per webhook, which stays the same when the sender retries it
export const newWebhookId = (): string =>
  `msg_${randomUUID().replaceAll('-', '')}`;

// standard webhooks timestamps are unix seconds
export const nowInSeconds = (): number => Math.floor(Date.now() / 1000);

import { describe, expect, it } from 'vitest';
import { createWebhookHeaders, newWebhookId, sign } from './standard-webhooks';

// the test vector from the standard webhooks spec
const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const webhookId = 'msg_p5jXN8AQM9LWM0D4loKWxJek';
const timestamp = 1614265330;
const body = '{"test": 2432232314}';
const expectedSignature = 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=';

describe('sign', () => {
  it('matches the standard webhooks test vector', () => {
    expect(sign(secret, webhookId, timestamp, body)).toBe(expectedSignature);
  });

  it('gives the same signature with or without the whsec_ prefix', () => {
    expect(sign(secret.replace('whsec_', ''), webhookId, timestamp, body)).toBe(
      expectedSignature,
    );
  });

  it('gives a different signature when the body is tampered with', () => {
    expect(sign(secret, webhookId, timestamp, '{"test": 1}')).not.toBe(
      expectedSignature,
    );
  });
});

describe('createWebhookHeaders', () => {
  it('returns the three standard webhooks headers', () => {
    expect(
      createWebhookHeaders({ secret, webhookId, timestamp, body }),
    ).toEqual({
      'webhook-id': webhookId,
      'webhook-timestamp': '1614265330',
      'webhook-signature': expectedSignature,
    });
  });
});

describe('newWebhookId', () => {
  it('returns a unique msg_ id', () => {
    expect(newWebhookId()).toMatch(/^msg_[0-9a-f]{32}$/);
    expect(newWebhookId()).not.toBe(newWebhookId());
  });
});

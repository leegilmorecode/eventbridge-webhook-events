/**
 * Plays the part of our ecommerce platform: signs order webhooks with the standard
 * webhooks scheme and posts them straight to the eventbridge webhook url, along with
 * some tampered, expired and malformed ones, so we can see the 200s, 403s and 400s.
 *
 * usage: npm run send     (reads the url and secret arn from cdk-outputs.json after a deploy)
 */

import { buildScenarios, runScenario } from './lib/scenarios';
import { getSigningSecret, getStackOutputs } from './lib/sender-config';

async function main() {
  const { webhookUrl, signingSecretArn, region } = getStackOutputs();
  const secret = await getSigningSecret(signingSecretArn, region);

  const { scenarios, orderId, orderWebhookId, refundWebhookId } =
    buildScenarios(secret);

  console.log(`sending webhooks for order ${orderId}\n`);

  // one at a time, so the duplicate always arrives after the original
  for (const scenario of scenarios) {
    const status = await runScenario(webhookUrl, scenario);
    const icon = status === scenario.expectedStatus ? '✔' : '✖';
    console.log(
      `${icon} ${status} ${scenario.name} (expected ${scenario.expectedStatus})`,
    );
  }

  console.log(`
order.created webhook-id:  ${orderWebhookId}
order.refunded webhook-id: ${refundWebhookId}

the fulfilment function only receives the order.created webhook (and only once),
while the analytics queue receives both`);
}

main().catch((error) => {
  console.error('\n✖ sending webhooks failed:', error.message);
  process.exit(1);
});

# Amazon EventBridge Webhook Events

In this article, we will cover how to receive signed Standard Webhooks with Amazon EventBridge webhook events, with no API Gateway or Lambda required at the edge, using TypeScript, the AWS CDK and our fictitious online guitar shop Gilmore Guitars.

![image](./docs/images/cover.png)

> Note: If you choose to deploy these resources you may be charged for usage.

You can find the associated article here: https://blog.serverlessadvocate.com/amazon-eventbridge-webhook-events-receive-webhooks-without-an-api-de2e0870697f

### Architecture

```mermaid
flowchart LR
  shop["Ecommerce platform<br/>(npm run send)<br/>signs each webhook"] -->|"HTTPS POST<br/>webhook-id, webhook-timestamp,<br/>webhook-signature"| url

  subgraph eb["Amazon EventBridge"]
    url["Managed webhook URL"] --> src["Webhook event source<br/>verifies the HMAC signature,<br/>rejects timestamps over 300s old,<br/>drops duplicates for 5 minutes"]
    src -->|"raw body as Data,<br/>webhook-id as Metadata"| bus["Custom Event Bus<br/>(orders)"]
    bus --> fulfilment["Fulfilment subscriber<br/>filter: Data type = order.created"]
    bus --> analytics["Analytics subscriber<br/>no filter"]
  end

  src -. "reads the signing secret" .-> sm["AWS Secrets Manager<br/>signing secret"]
  src -->|"200 / 400 / 403"| shop

  fulfilment -->|"one event at a time,<br/>waits for the result"| fn["Fulfil order Lambda<br/>(Event Function)"]
  fn -->|"conditional write,<br/>once per order"| ddb[("Amazon DynamoDB<br/>orders table")]
  analytics --> sqs["Amazon SQS<br/>analytics queue"]

  fulfilment -. "after retries" .-> dlq["Amazon SQS<br/>dead letter queue"]
  analytics -. "after retries" .-> dlq
```

1. The ecommerce platform signs each order webhook with the Standard Webhooks scheme and posts it to the EventBridge-managed webhook URL. There's no API Gateway or Lambda function in front of the bus.
2. The webhook event source reads the signing secret and checks the signature, the timestamp and for duplicates. A bad signature or an expired timestamp gets a `403`, invalid JSON gets a `400`, and a duplicate gets a `200` but is dropped.
3. Accepted webhooks are published to the bus. The raw body becomes `Data`, and the `webhook-id` header is copied into `Metadata`. There's no `source` or `detail-type`, so subscribers filter on the body itself.
4. The fulfilment subscriber only takes `order.created` webhooks. It invokes the fulfilment function one event at a time and waits for the result. The function records the fulfilment in DynamoDB with a conditional write, so an order is only fulfilled once.
5. The analytics subscriber has no filter, and sends every order webhook to an SQS queue.
6. If a delivery keeps failing, EventBridge retries it and then sends it to the dead letter queue.

### What gets deployed

- A new Custom Event Bus (`AWS::EventsV2::EventBus`) for our order webhooks.
- A webhook event source on the bus, which gives us an EventBridge-managed HTTPS webhook URL. It verifies each Standard Webhooks HMAC signature, rejects timestamps more than 300 seconds old, and drops duplicates within 5 minutes.
- A fulfilment subscriber, filtered to `order.created` webhooks, which invokes the fulfilment Lambda function (which records the fulfilment in Amazon DynamoDB).
- An analytics subscriber with no filter, which sends every order webhook to an Amazon SQS queue.

The AWS CDK `aws-eventsv2` L1 constructs don't type the webhook configuration yet, so it's set with an escape hatch in `guitar-shop-service/app-constructs/standard-webhook-event-source`.

### Sending test webhooks

Once deployed, run the following command in the `guitar-shop-service` folder. It plays the part of our ecommerce platform. It signs order webhooks with the Standard Webhooks scheme and posts them straight to the webhook URL. It also sends some tampered, expired and malformed ones:

```
npm run send
```

```
✔ 200 order.created (expected 200)
✔ 200 order.refunded (expected 200)
✔ 200 order.created resent (dropped as a duplicate) (expected 200)
✔ 403 tampered body (expected 403)
✔ 403 expired timestamp (10 minutes old) (expected 403)
✔ 403 signed with the wrong secret (expected 403)
✔ 403 no signature header (expected 403)
✔ 400 invalid json body (expected 400)
```

The script reads the webhook URL and the signing secret's ARN from the `cdk-outputs.json` file, and then reads the signing secret from AWS Secrets Manager. That means your AWS credentials need access to the secret.

> 💡 Note: The webhook URL is a credential. Anyone with it can attempt requests, and it appears in stack describe output and drift results. We only output it so the scripts can find it in this demo, so don't output it in production.

### Deploying the Solution

To deploy the solution do the following which will deploy the `develop` environment to `eu-west-1`:

1. In the `guitar-shop-service` folder run `npm i`.
2. In `guitar-shop-service/app-config/app-config.ts` replace the placeholder account ids (i.e. `111111111111` for `develop`) with your own AWS account ids. Ephemeral environments (i.e. `pr-123`) deploy to the `develop` account.
3. Make sure your AWS credentials are for the `develop` account (i.e. `export AWS_PROFILE=<your-develop-profile>`), and that the account is bootstrapped in `eu-west-1` (`npx cdk bootstrap aws://<account-id>/eu-west-1`). If you change the region, check the new Custom Event Bus is available there first.
4. In the `guitar-shop-service` folder run the following `npm run deploy:develop`.
5. In the `guitar-shop-service` folder run the following `npm run send` to send the test webhooks (see [Sending test webhooks](#sending-test-webhooks)). You can then see the fulfilment in the orders table, and both webhooks on the analytics queue.

To remove the solution run the following:

1. In the `guitar-shop-service` folder run the following `npm run remove:develop`.

### Running the tests

In the `guitar-shop-service` folder run `npm test`. The tests cover the fulfilment handler and domain, the Standard Webhooks signer (against the spec's test vector), and the synthesised CloudFormation for both stacks.

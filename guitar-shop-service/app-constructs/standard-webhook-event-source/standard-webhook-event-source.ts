import * as cdk from 'aws-cdk-lib';
import * as eventsv2 from 'aws-cdk-lib/aws-eventsv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import type * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';

import { Construct } from 'constructs';

interface StandardWebhookEventSourceProps {
  /**
   * The event source name
   */
  name: string;
  /**
   * The event source description
   */
  description?: string;
  /**
   * The arn of the (new) custom event bus the webhooks are published to
   */
  eventBusArn: string;
  /**
   * The secret the sender signs its webhooks with: a base64 string, optionally prefixed
   * with whsec_ (as standard webhooks providers issue them). We pass it to eventbridge
   * with a cloudformation dynamic reference, so its value never appears in the template
   */
  signingSecret: secretsmanager.ISecret;
  /**
   * How far the webhook-timestamp header can be from now before the request is rejected
   * as expired (1-900 seconds)
   */
  timestampToleranceInSeconds: number;
  /**
   * Any extra http headers to copy into the event Metadata (the webhook-id is always copied)
   */
  metadataHttpHeaders?: string[];
}

// the standard webhooks headers (https://www.standardwebhooks.com)
export const standardWebhookHeaders = {
  id: 'webhook-id',
  timestamp: 'webhook-timestamp',
  signature: 'webhook-signature',
} as const;

// how eventbridge verifies a standard webhooks signature: a base64 hmac-sha256 over
// '<webhook-id>.<webhook-timestamp>.<body>', sent as 'v1,<signature>' with several
// signatures separated by a space (which is how a sender rotates its secret)
const standardWebhooksHmacConfiguration = {
  Algorithm: 'SHA256',
  Encoding: 'BASE64',
  SignedMessageComposition: 'MESSAGE_ID_DOT_TIMESTAMP_DOT_BODY',
  SignatureHttpHeader: standardWebhookHeaders.signature,
  SignaturePrefix: 'v1,',
  Delimiter: ' ',
  MessageIdHttpHeader: standardWebhookHeaders.id,
  TimestampHttpHeader: standardWebhookHeaders.timestamp,
  // the secret is base64, and eventbridge strips any whsec_ prefix before decoding it
  SecretEncoding: 'BASE64',
};

/**
 * A webhook event source on the new custom event bus, verifying Standard Webhooks
 * signatures. EventBridge gives us a managed https webhook url, so there is no api
 * gateway or lambda function at the edge.
 *
 * The aws-eventsv2 L1 (CfnEventSource) only types the aws service and partner
 * configurations today, so we set the WebhookEventsConfiguration with an escape hatch.
 */
export class StandardWebhookEventSource extends Construct {
  public readonly eventSource: eventsv2.CfnEventSource;
  public readonly role: iam.Role;
  /**
   * The webhook url. It's fixed for the life of the event source, and anyone with it
   * can attempt requests, so treat it as a credential
   */
  public readonly webhookUrl: string;
  /**
   * The arn of the secrets manager secret eventbridge keeps its copy of the signing secret in
   */
  public readonly secretArn: string;

  constructor(
    scope: Construct,
    id: string,
    props: StandardWebhookEventSourceProps,
  ) {
    super(scope, id);

    const {
      name,
      description,
      eventBusArn,
      signingSecret,
      timestampToleranceInSeconds,
      metadataHttpHeaders = [],
    } = props;

    // eventbridge assumes this role to read the signing secret (on every request) and to
    // publish the webhook to the bus. eventbridge stores its copy of the secret under the
    // events-webhook! prefix. the permissions are inline, so they exist before the source does
    this.role = new iam.Role(this, `${id}Role`, {
      assumedBy: new iam.ServicePrincipal('events.amazonaws.com'),
      description: `Allows the ${name} webhook event source to publish to its bus`,
      inlinePolicies: {
        webhookEventSource: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              sid: 'PublishWebhookEvents',
              actions: ['events:PutWebhookEvents'],
              resources: [eventBusArn],
            }),
            new iam.PolicyStatement({
              sid: 'ReadWebhookSecret',
              actions: ['secretsmanager:GetSecretValue'],
              resources: [
                cdk.Stack.of(this).formatArn({
                  service: 'secretsmanager',
                  resource: 'secret',
                  resourceName: 'events-webhook!*',
                  arnFormat: cdk.ArnFormat.COLON_RESOURCE_NAME,
                }),
              ],
            }),
          ],
        }),
      },
    });

    this.eventSource = new eventsv2.CfnEventSource(this, `${id}EventSource`, {
      name,
      description,
      eventBusArn,
      // the webhook variant isn't in the L1 types yet, so we set it with an override below
      configuration: {},
    });

    this.eventSource.addPropertyOverride(
      'Configuration.WebhookEventsConfiguration',
      {
        RoleArn: this.role.roleArn,
        AuthConfiguration: {
          HmacAuthConfiguration: {
            ...standardWebhooksHmacConfiguration,
            TimestampToleranceInSeconds: timestampToleranceInSeconds,
            // a dynamic reference ({{resolve:secretsmanager:...}}) which cloudformation
            // resolves at deploy time. it's only read on create (we rotate with the
            // RotateWebhookCredentials api, which keeps the same webhook url)
            SecretValue: signingSecret.secretValue.unsafeUnwrap(),
          },
        },
        // drop identical requests (a hash of the body and copied headers) within 5 minutes.
        // standard webhooks retries keep the same webhook-id and body, so they are dropped
        DeduplicationConfiguration: {
          DeduplicationType: 'CONTENT_BASED',
        },
        // headers are only on the event if we copy them into its Metadata (lowercased)
        MetadataHttpHeaders: [
          standardWebhookHeaders.id,
          ...metadataHttpHeaders,
        ],
      },
    );

    // at synth, cdk validates the template against the cloudformation schema bundled with
    // aws-cdk-lib, which predates webhook event sources and so rejects the configuration
    // above. we acknowledge just those two rules, and only for this event source
    const reason =
      'The bundled CloudFormation schema predates WebhookEventsConfiguration';
    cdk.Validations.of(this.eventSource).acknowledge(
      // 'WebhookEventsConfiguration' was unexpected
      { id: 'CloudFormation-Validate::F3002', reason },
      // Configuration must have AwsServiceEventsConfiguration or PartnerEventsConfiguration
      { id: 'CloudFormation-Validate::F3018', reason },
    );

    this.webhookUrl = this.eventSource
      .getAtt('Details.WebhookDetails.WebhookUrl')
      .toString();
    this.secretArn = this.eventSource
      .getAtt('Details.WebhookDetails.SecretArn')
      .toString();
  }
}

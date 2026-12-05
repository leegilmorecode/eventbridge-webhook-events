import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from 'vitest';

import { GuitarShopServiceStatefulStack } from './stateful';

let template: Template;

beforeAll(() => {
  const app = new cdk.App();
  const stack = new GuitarShopServiceStatefulStack(app, 'StatefulStack', {
    env: { account: '111111111111', region: 'eu-west-1' },
    stateful: {
      tableName: 'gilmore-guitars-orders-test',
      eventBusName: 'gilmore-guitars-orders-test',
      timestampToleranceInSeconds: 300,
    },
    shared: { stage: 'test' },
  });
  template = Template.fromStack(stack);
});

const getEventSource = () => {
  const [eventSource] = Object.values(
    template.findResources('AWS::EventsV2::EventSource'),
  );
  return eventSource.Properties;
};

describe('the webhook event source', () => {
  it('only has the webhook configuration (the escape hatch adds it)', () => {
    expect(Object.keys(getEventSource().Configuration)).toEqual([
      'WebhookEventsConfiguration',
    ]);
  });

  it('verifies standard webhooks signatures', () => {
    template.hasResourceProperties('AWS::EventsV2::EventSource', {
      Configuration: {
        WebhookEventsConfiguration: {
          AuthConfiguration: {
            HmacAuthConfiguration: Match.objectLike({
              Algorithm: 'SHA256',
              Encoding: 'BASE64',
              SignedMessageComposition: 'MESSAGE_ID_DOT_TIMESTAMP_DOT_BODY',
              SignatureHttpHeader: 'webhook-signature',
              SignaturePrefix: 'v1,',
              Delimiter: ' ',
              MessageIdHttpHeader: 'webhook-id',
              TimestampHttpHeader: 'webhook-timestamp',
              TimestampToleranceInSeconds: 300,
              SecretEncoding: 'BASE64',
            }),
          },
          DeduplicationConfiguration: { DeduplicationType: 'CONTENT_BASED' },
          MetadataHttpHeaders: ['webhook-id'],
        },
      },
    });
  });

  it('passes the signing secret as a dynamic reference, never its value', () => {
    const { SecretValue } =
      getEventSource().Configuration.WebhookEventsConfiguration
        .AuthConfiguration.HmacAuthConfiguration;

    expect(JSON.stringify(SecretValue)).toContain('{{resolve:secretsmanager:');
  });

  it('can publish to the bus and read the eventbridge managed secret', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Principal: { Service: 'events.amazonaws.com' },
          }),
        ],
      },
      Policies: [
        {
          PolicyName: 'webhookEventSource',
          PolicyDocument: {
            Statement: [
              Match.objectLike({
                Sid: 'PublishWebhookEvents',
                Action: 'events:PutWebhookEvents',
              }),
              Match.objectLike({
                Sid: 'ReadWebhookSecret',
                Action: 'secretsmanager:GetSecretValue',
                Resource: {
                  'Fn::Join': [
                    '',
                    Match.arrayWith([
                      ':secretsmanager:eu-west-1:111111111111:secret:events-webhook!*',
                    ]),
                  ],
                },
              }),
            ],
          },
        },
      ],
    });
  });
});

describe('the event bus', () => {
  it('is the new custom event bus', () => {
    template.hasResourceProperties('AWS::EventsV2::EventBus', {
      Name: 'gilmore-guitars-orders-test',
    });
  });
});

import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, it } from 'vitest';

import { GuitarShopServiceStatefulStack } from '../stateful/stateful';
import { GuitarShopServiceStatelessStack } from './stateless';

let template: Template;

beforeAll(() => {
  const app = new cdk.App();
  const env = { account: '111111111111', region: 'eu-west-1' };
  const stateful = {
    tableName: 'gilmore-guitars-orders-test',
    eventBusName: 'gilmore-guitars-orders-test',
    timestampToleranceInSeconds: 300,
  };
  const shared = {
    stage: 'test',
    serviceName: 'gilmore-guitars-service-test',
    metricNamespace: 'gilmore-guitars-test',
    logLevel: 'DEBUG' as const,
  };

  const statefulStack = new GuitarShopServiceStatefulStack(
    app,
    'StatefulStack',
    { env, stateful, shared },
  );

  const stack = new GuitarShopServiceStatelessStack(app, 'StatelessStack', {
    env,
    stateful,
    shared,
    stateless: {
      memorySize: 512,
      timeoutSeconds: 10,
      maxRetryAttempts: 3,
      maxEventAgeSeconds: 3600,
    },
    table: statefulStack.table,
    eventBusArn: statefulStack.eventBusArn,
    analyticsQueue: statefulStack.analyticsQueue,
    deadLetterQueue: statefulStack.deadLetterQueue,
  });

  template = Template.fromStack(stack);
});

describe('the fulfilment subscriber', () => {
  it('only takes order.created webhooks, filtering on the raw body', () => {
    template.hasResourceProperties('AWS::EventsV2::Subscriber', {
      Name: 'gilmore-guitars-fulfilment-test',
      FilterConfiguration: {
        Filters: [{ Scope: 'DATA', Pattern: '{"type":["order.created"]}' }],
      },
    });
  });

  it('invokes the function synchronously with one event at a time', () => {
    template.hasResourceProperties('AWS::EventsV2::Subscriber', {
      Name: 'gilmore-guitars-fulfilment-test',
      InvokeConfiguration: Match.objectLike({
        LambdaParameters: { InvocationType: 'REQUEST_RESPONSE' },
      }),
      BatchConfiguration: { MaxBatchSize: 1 },
      Transformer: { Type: 'WITH_METADATA' },
      RetryPolicy: { MaxRetryAttempts: 3, MaxEventAgeInSeconds: 3600 },
      OnFailureConfiguration: { Arn: Match.anyValue() },
    });
  });
});

describe('the analytics subscriber', () => {
  it('takes every webhook (no filter)', () => {
    template.hasResourceProperties('AWS::EventsV2::Subscriber', {
      Name: 'gilmore-guitars-analytics-test',
      FilterConfiguration: Match.absent(),
      Transformer: { Type: 'WITH_METADATA' },
    });
  });
});

describe('the fulfilment function', () => {
  it('runs on node 24', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'gilmore-guitars-fulfil-order-test',
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
    });
  });

  it('configures powertools, without logging the event', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'gilmore-guitars-fulfil-order-test',
      TracingConfig: { Mode: 'Active' },
      Environment: {
        Variables: Match.objectLike({
          POWERTOOLS_SERVICE_NAME: 'gilmore-guitars-service-test',
          POWERTOOLS_LOG_LEVEL: 'DEBUG',
          POWERTOOLS_LOGGER_LOG_EVENT: 'false',
          POWERTOOLS_METRICS_NAMESPACE: 'gilmore-guitars-test',
        }),
      },
    });
  });
});

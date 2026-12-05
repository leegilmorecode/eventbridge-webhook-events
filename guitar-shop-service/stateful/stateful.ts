import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import type * as sqs from 'aws-cdk-lib/aws-sqs';

import type { Construct } from 'constructs';
import {
  DynamoDbTable,
  EventBus,
  SqsQueue,
  StandardWebhookEventSource,
} from '../app-constructs';
import type { Stage } from '../types';
import { getRemovalPolicyFromStage } from '../utils';

export interface StatefulStackProps extends cdk.StackProps {
  stateful: {
    tableName: string;
    eventBusName: string;
    timestampToleranceInSeconds: number;
  };
  shared: {
    stage: Stage | string;
  };
}

export class GuitarShopServiceStatefulStack extends cdk.Stack {
  public readonly table: dynamodb.TableV2;
  public readonly eventBusArn: string;
  public readonly analyticsQueue: sqs.Queue;
  public readonly deadLetterQueue: sqs.Queue;

  constructor(scope: Construct, id: string, props: StatefulStackProps) {
    super(scope, id, props);

    const {
      stateful: { tableName, eventBusName, timestampToleranceInSeconds },
      shared: { stage },
    } = props;

    const removalPolicy = getRemovalPolicyFromStage(stage);

    // create the orders table (the fulfilment function records each order it fulfils):
    this.table = new DynamoDbTable(this, 'OrdersTable', {
      tableName,
      partitionKey: {
        name: 'pk',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'sk',
        type: dynamodb.AttributeType.STRING,
      },
      removalPolicy,
    }).table;

    // the new custom event bus that the order webhooks are published to
    const { eventBusArn } = new EventBus(this, 'OrdersBus', {
      name: eventBusName,
      description: 'Gilmore Guitars order webhooks from our ecommerce platform',
      removalPolicy,
    });
    this.eventBusArn = eventBusArn;

    // For this demo our sender script plays the platform, so we generate one: 44 letters and digits is always valid
    // base64, which decodes to a 33 byte hmac key
    const signingSecret = new secretsmanager.Secret(this, 'SigningSecret', {
      secretName: `gilmore-guitars-webhook-signing-secret-${stage}`,
      description:
        'The secret our ecommerce platform signs order webhooks with',
      generateSecretString: {
        passwordLength: 44,
        excludePunctuation: true,
        includeSpace: false,
      },
      removalPolicy,
    });

    // the webhook event source: eventbridge gives us a managed https url, verifies each
    // standard webhooks signature and publishes the raw body to the bus
    const { webhookUrl } = new StandardWebhookEventSource(
      this,
      'OrdersWebhookSource',
      {
        name: `gilmore-guitars-ecommerce-${stage}`,
        description: 'Order webhooks from our ecommerce platform',
        eventBusArn,
        signingSecret,
        timestampToleranceInSeconds,
      },
    );

    // the analytics team takes every order webhook from this queue
    this.analyticsQueue = new SqsQueue(this, 'AnalyticsQueue', {
      queueName: `gilmore-guitars-analytics-${stage}`,
      retentionPeriod: cdk.Duration.days(14),
      removalPolicy,
    }).queue;

    // events land here when a subscriber has run out of retries
    this.deadLetterQueue = new SqsQueue(this, 'SubscriberDeadLetterQueue', {
      queueName: `gilmore-guitars-subscriber-dlq-${stage}`,
      retentionPeriod: cdk.Duration.days(14),
      removalPolicy,
    }).queue;

    // note: the webhook url is a credential (anyone with it can attempt requests, and
    // it appears in stack describe output and drift results). we only output it so the
    // sender script can find it in this demo. in production, don't output it!
    new cdk.CfnOutput(this, 'WebhookUrl', {
      description: 'The EventBridge webhook url (treat it as a credential)',
      value: webhookUrl,
    });

    // the bundled cloudformation schema doesn't know the webhook GetAtt attributes yet
    cdk.Validations.of(this).acknowledge({
      id: 'CloudFormation-Validate::F6101',
      reason:
        'The bundled CloudFormation schema predates Details.WebhookDetails.WebhookUrl',
    });

    new cdk.CfnOutput(this, 'SigningSecretArn', {
      description: 'The secret our sender script signs its webhooks with',
      value: signingSecret.secretArn,
    });

    new cdk.CfnOutput(this, 'AnalyticsQueueUrl', {
      description: 'The analytics queue which receives every order webhook',
      value: this.analyticsQueue.queueUrl,
    });

    new cdk.CfnOutput(this, 'TableName', {
      description: 'The orders table the fulfilment function writes to',
      value: this.table.tableName,
    });
  }
}

import * as path from 'node:path';

import * as cdk from 'aws-cdk-lib';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import type * as sqs from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';

import type { LogLevel } from '../app-config';
import { BusSubscriber, LambdaFunction } from '../app-constructs';
import type { Stage } from '../types';
import { getRemovalPolicyFromStage } from '../utils';

export interface StatelessStackProps extends cdk.StackProps {
  stateless: {
    memorySize: number;
    timeoutSeconds: number;
    maxRetryAttempts: number;
    maxEventAgeSeconds: number;
  };
  shared: {
    stage: Stage | string;
    serviceName: string;
    metricNamespace: string;
    logLevel: LogLevel;
  };
  stateful: {
    tableName: string;
  };
  table: dynamodb.ITableV2;
  eventBusArn: string;
  analyticsQueue: sqs.IQueue;
  deadLetterQueue: sqs.IQueue;
}

export class GuitarShopServiceStatelessStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: StatelessStackProps) {
    super(scope, id, props);

    const {
      shared: { stage, serviceName, metricNamespace, logLevel },
      stateless: {
        memorySize,
        timeoutSeconds,
        maxRetryAttempts,
        maxEventAgeSeconds,
      },
      stateful: { tableName },
      table,
      eventBusArn,
      analyticsQueue,
      deadLetterQueue,
    } = props;

    // the fulfilment function, which picks and ships each new order
    const { function: fulfilOrderFunction } = new LambdaFunction(
      this,
      'FulfilOrder',
      {
        functionName: `gilmore-guitars-fulfil-order-${stage}`,
        description: `Gilmore Guitars fulfil order ${stage}`,
        entry: path.join(
          __dirname,
          './src/adapters/primary/fulfil-order/fulfil-order.adapter.ts',
        ),
        removalPolicy: getRemovalPolicyFromStage(stage),
        timeout: cdk.Duration.seconds(timeoutSeconds),
        memorySize,
        environment: {
          STAGE: stage,
          TABLE_NAME: tableName,
          // powertools config for the logger, tracer and metrics. we don't log the
          // incoming event, as the webhook body holds customer data
          POWERTOOLS_SERVICE_NAME: serviceName,
          POWERTOOLS_LOG_LEVEL: logLevel,
          POWERTOOLS_LOGGER_LOG_EVENT: 'false',
          POWERTOOLS_METRICS_NAMESPACE: metricNamespace,
          POWERTOOLS_TRACE_ENABLED: 'true',
          POWERTOOLS_TRACER_CAPTURE_HTTPS_REQUESTS: 'true',
          POWERTOOLS_TRACER_CAPTURE_RESPONSE: 'true',
          POWERTOOLS_TRACER_CAPTURE_ERROR: 'true',
        },
      },
    );

    // give the fulfilment function access to write to the orders table
    table.grantWriteData(fulfilOrderFunction);

    // the fulfilment subscriber only takes order.created webhooks. the filter is matched
    // against the raw webhook body (there is no source or detail-type on webhook events)
    new BusSubscriber(this, 'FulfilmentSubscriber', {
      name: `gilmore-guitars-fulfilment-${stage}`,
      description: 'Fulfils new orders',
      eventBusArn,
      target: fulfilOrderFunction,
      deadLetterQueue,
      dataFilterPattern: { type: ['order.created'] },
      maxRetryAttempts,
      maxEventAgeSeconds,
    });

    // the analytics subscriber has no filter, so it takes every order webhook
    new BusSubscriber(this, 'AnalyticsSubscriber', {
      name: `gilmore-guitars-analytics-${stage}`,
      description: 'Sends every order webhook to analytics',
      eventBusArn,
      target: analyticsQueue,
      deadLetterQueue,
      maxRetryAttempts,
      maxEventAgeSeconds,
    });
  }
}

import * as eventsv2 from 'aws-cdk-lib/aws-eventsv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import type * as lambda from 'aws-cdk-lib/aws-lambda';
import type * as sqs from 'aws-cdk-lib/aws-sqs';

import { Construct } from 'constructs';

interface BusSubscriberProps {
  /**
   * The subscriber name
   */
  name: string;
  /**
   * The subscriber description
   */
  description?: string;
  /**
   * The arn of the (new) custom event bus to subscribe to
   */
  eventBusArn: string;
  /**
   * The lambda function or sqs queue the matching events are delivered to
   */
  target: lambda.IFunction | sqs.IQueue;
  /**
   * Where events go once eventbridge has given up retrying them
   */
  deadLetterQueue: sqs.IQueue;
  /**
   * An event pattern matched against the event's Data (the raw webhook body).
   * Leave it out to receive every event on the bus
   */
  dataFilterPattern?: Record<string, unknown>;
  /**
   * How many times eventbridge retries a failed delivery
   */
  maxRetryAttempts: number;
  /**
   * How old an event can get (in seconds) before eventbridge stops retrying it
   */
  maxEventAgeSeconds: number;
}

const isFunction = (
  target: lambda.IFunction | sqs.IQueue,
): target is lambda.IFunction => 'functionArn' in target;

/**
 * A subscriber on the new custom event bus (AWS::EventsV2::Subscriber), which takes the
 * place of a rule and target on the classic bus. Every subscriber gets its own delivery
 * role, a retry policy and a dead letter queue.
 */
export class BusSubscriber extends Construct {
  public readonly subscriber: eventsv2.CfnSubscriber;
  public readonly role: iam.Role;

  constructor(scope: Construct, id: string, props: BusSubscriberProps) {
    super(scope, id);

    const {
      name,
      description,
      eventBusArn,
      target,
      deadLetterQueue,
      dataFilterPattern,
      maxRetryAttempts,
      maxEventAgeSeconds,
    } = props;

    // eventbridge assumes this role to deliver events to the target (and the dead letter queue)
    this.role = new iam.Role(this, `${id}Role`, {
      assumedBy: new iam.ServicePrincipal('events.amazonaws.com'),
      description: `Allows the ${name} subscriber to deliver its events`,
    });

    deadLetterQueue.grantSendMessages(this.role);

    let invokeConfiguration: eventsv2.CfnSubscriber.InvokeConfigurationProperty;
    let batchConfiguration:
      eventsv2.CfnSubscriber.BatchConfigurationProperty | undefined;

    if (isFunction(target)) {
      target.grantInvoke(this.role);
      invokeConfiguration = {
        targetArn: target.functionArn,
        roleArn: this.role.roleArn,
        // wait for the function, so a function error counts as a failed delivery
        // (and is retried, then sent to the dead letter queue)
        lambdaParameters: { invocationType: 'REQUEST_RESPONSE' },
      };
      // one event per invocation, so the function gets a single object (not an array)
      // and a bad event can't fail (and replay) the events delivered alongside it
      batchConfiguration = { maxBatchSize: 1 };
    } else {
      // eventbridge sends one sqs message per event (in batches of up to 10)
      target.grantSendMessages(this.role);
      invokeConfiguration = {
        targetArn: target.queueArn,
        roleArn: this.role.roleArn,
      };
    }

    this.subscriber = new eventsv2.CfnSubscriber(this, `${id}Subscriber`, {
      name,
      description,
      eventBusArn,
      invokeConfiguration,
      batchConfiguration,
      // webhook events have no source or detail-type envelope, so we filter on the raw
      // body with the DATA scope. a pattern written for the classic envelope (i.e. on
      // detail) silently matches nothing
      filterConfiguration: dataFilterPattern
        ? {
            filters: [
              { scope: 'DATA', pattern: JSON.stringify(dataFilterPattern) },
            ],
          }
        : undefined,
      // deliver { Data, Metadata, SystemMetadata } rather than just the body, so the target
      // gets the copied webhook-id header and the eventbridge event id
      transformer: { type: 'WITH_METADATA' },
      retryPolicy: {
        maxRetryAttempts,
        maxEventAgeInSeconds: maxEventAgeSeconds,
      },
      onFailureConfiguration: { arn: deadLetterQueue.queueArn },
    });

    // the role's permissions must be in place before eventbridge starts delivering
    this.subscriber.node.addDependency(this.role);
  }
}

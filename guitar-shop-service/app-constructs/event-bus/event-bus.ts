import type * as cdk from 'aws-cdk-lib';
import * as eventsv2 from 'aws-cdk-lib/aws-eventsv2';

import { Construct } from 'constructs';

interface EventBusProps extends Pick<
  eventsv2.CfnEventBusProps,
  'name' | 'description'
> {
  /**
   * The event bus name
   */
  name: string;
  /**
   * The removal policy for the event bus
   */
  removalPolicy: cdk.RemovalPolicy;
}

/**
 * The new Custom Event Bus (AWS::EventsV2::EventBus), which is the bus that supports
 * webhook event sources. It has its own api (eventsv2) and isn't the same as the
 * 'Custom Event Bus - Classic' that the aws-events L2 constructs create.
 *
 * There are no L2 constructs for the new bus yet, so we wrap the L1.
 */
export class EventBus extends Construct {
  public readonly eventBus: eventsv2.CfnEventBus;
  public readonly eventBusArn: string;

  constructor(scope: Construct, id: string, props: EventBusProps) {
    super(scope, id);

    const { removalPolicy, ...customProps } = props;

    this.eventBus = new eventsv2.CfnEventBus(this, `${id}EventBus`, {
      ...customProps,
    });

    this.eventBus.applyRemovalPolicy(removalPolicy);

    this.eventBusArn = this.eventBus.attrEventBusArn;
  }
}

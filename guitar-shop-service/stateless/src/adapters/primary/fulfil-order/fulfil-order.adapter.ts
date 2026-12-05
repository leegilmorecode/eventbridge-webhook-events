import { injectLambdaContext } from '@aws-lambda-powertools/logger/middleware';
import { MetricUnit, Metrics } from '@aws-lambda-powertools/metrics';
import { logMetrics } from '@aws-lambda-powertools/metrics/middleware';
import { Tracer } from '@aws-lambda-powertools/tracer';
import { captureLambdaHandler } from '@aws-lambda-powertools/tracer/middleware';
import middy from '@middy/core';

import { orderCreatedWebhookSchema } from '@schemas/order-created-webhook';
import { webhookEventSchema } from '@schemas/webhook-event';
import { errorHandler, logger, validate } from '@shared';
import { fulfilOrderUseCase } from '@use-cases/fulfil-order';

const tracer = new Tracer({});
const metrics = new Metrics({});
// note the logger is a singleton so we import it from @shared

const orderCreatedEventSchema = webhookEventSchema(orderCreatedWebhookSchema);

// invoked by the fulfilment subscriber with one order.created webhook at a time. there is
// no api gateway in front of us: eventbridge verified the webhook signature and timestamp
// before it published the webhook to the bus
export const fulfilOrderAdapter = async (event: unknown): Promise<void> => {
  try {
    const {
      Data: webhook,
      Metadata: { 'webhook-id': webhookId },
      SystemMetadata,
    } = validate(orderCreatedEventSchema, event);

    // the webhook-id and eventbridge event id go on every log line from here on
    // (injectLambdaContext resets them at the end of the invocation)
    logger.appendKeys({
      webhookId,
      eventId: SystemMetadata?.['aws:EventId'],
    });

    const { alreadyFulfilled } = await fulfilOrderUseCase(webhookId, webhook);

    tracer.putAnnotation('SuccessfulFulfilOrder', true);
    metrics.addMetric(
      alreadyFulfilled ? 'OrderAlreadyFulfilled' : 'SuccessfulFulfilOrder',
      MetricUnit.Count,
      1,
    );
  } catch (error) {
    tracer.putAnnotation('SuccessfulFulfilOrder', false);
    metrics.addMetric('FulfilOrderError', MetricUnit.Count, 1);

    // logs and rethrows, so the subscriber counts the delivery as failed
    errorHandler(error);
  }
};

// note: there is no http error handler middleware (as there would be behind an api), as
// it would turn our errors into responses, which eventbridge treats as delivered
export const handler = middy(fulfilOrderAdapter)
  .use(injectLambdaContext(logger, { resetKeys: true }))
  .use(captureLambdaHandler(tracer))
  .use(logMetrics(metrics));

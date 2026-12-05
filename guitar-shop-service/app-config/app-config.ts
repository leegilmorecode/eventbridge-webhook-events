import { Region, Stage } from '../types';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface EnvironmentConfig {
  shared: {
    stage: Stage | string;
    serviceName: string;
    // the cloudwatch namespace the fulfilment function publishes its custom metrics to
    metricNamespace: string;
    logLevel: LogLevel;
  };
  env: {
    // the aws account id (12 digits) the stage deploys to
    account: string;
    region: string;
  };
  stateless: {
    // the memory size of the fulfilment function in mb
    memorySize: number;
    // how long the fulfilment function can run. eventbridge waits up to 30 seconds (the
    // default invocation timeout) for a lambda subscriber, so keep this well under it
    timeoutSeconds: number;
    // how many times eventbridge retries a failed delivery before sending it to the dead letter queue
    maxRetryAttempts: number;
    // how old an event can get (in seconds) before eventbridge stops retrying it
    maxEventAgeSeconds: number;
  };
  stateful: {
    tableName: string;
    eventBusName: string;
    // how far the webhook-timestamp header can be from now before the request is
    // rejected as expired with a 403 (1-900 seconds, default 300)
    timestampToleranceInSeconds: number;
  };
}

// todo: replace these placeholder account ids with your own before deploying. cdk will
// refuse to deploy a stage whose account doesn't match the credentials you deploy with
const accounts: Record<Stage, string> = {
  [Stage.develop]: '111111111111',
  [Stage.test]: '222222222222',
  [Stage.staging]: '333333333333',
  [Stage.prod]: '444444444444',
};

// we pin the region to dublin (check the new custom event bus is available in your region)
const region = Region.dublin;

export const getEnvironmentConfig = (stage: string): EnvironmentConfig => {
  switch (stage) {
    case Stage.test:
      return {
        shared: {
          stage: Stage.test,
          serviceName: `gilmore-guitars-service-${Stage.test}`,
          metricNamespace: `gilmore-guitars-${Stage.test}`,
          logLevel: 'DEBUG',
        },
        env: { account: accounts[Stage.test], region },
        stateless: {
          memorySize: 512,
          timeoutSeconds: 10,
          maxRetryAttempts: 3,
          maxEventAgeSeconds: 3600,
        },
        stateful: {
          tableName: `gilmore-guitars-orders-${Stage.test}`,
          eventBusName: `gilmore-guitars-orders-${Stage.test}`,
          timestampToleranceInSeconds: 300,
        },
      };
    case Stage.staging:
      return {
        shared: {
          stage: Stage.staging,
          serviceName: `gilmore-guitars-service-${Stage.staging}`,
          metricNamespace: `gilmore-guitars-${Stage.staging}`,
          logLevel: 'INFO',
        },
        env: { account: accounts[Stage.staging], region },
        stateless: {
          memorySize: 1024,
          timeoutSeconds: 10,
          maxRetryAttempts: 10,
          maxEventAgeSeconds: 3600,
        },
        stateful: {
          tableName: `gilmore-guitars-orders-${Stage.staging}`,
          eventBusName: `gilmore-guitars-orders-${Stage.staging}`,
          timestampToleranceInSeconds: 300,
        },
      };
    case Stage.prod:
      return {
        shared: {
          stage: Stage.prod,
          serviceName: `gilmore-guitars-service-${Stage.prod}`,
          metricNamespace: `gilmore-guitars-${Stage.prod}`,
          logLevel: 'INFO',
        },
        env: { account: accounts[Stage.prod], region },
        stateless: {
          memorySize: 1024,
          timeoutSeconds: 10,
          maxRetryAttempts: 10,
          maxEventAgeSeconds: 3600,
        },
        stateful: {
          tableName: `gilmore-guitars-orders-${Stage.prod}`,
          eventBusName: `gilmore-guitars-orders-${Stage.prod}`,
          timestampToleranceInSeconds: 300,
        },
      };
    case Stage.develop:
      return {
        shared: {
          stage: Stage.develop,
          serviceName: `gilmore-guitars-service-${Stage.develop}`,
          metricNamespace: `gilmore-guitars-${Stage.develop}`,
          logLevel: 'DEBUG',
        },
        env: { account: accounts[Stage.develop], region },
        stateless: {
          memorySize: 512,
          timeoutSeconds: 10,
          maxRetryAttempts: 3,
          maxEventAgeSeconds: 3600,
        },
        stateful: {
          tableName: `gilmore-guitars-orders-${Stage.develop}`,
          eventBusName: `gilmore-guitars-orders-${Stage.develop}`,
          timestampToleranceInSeconds: 300,
        },
      };
    default:
      // ephemeral environments (i.e. pr-123 or feature branches)
      return {
        shared: {
          stage: stage,
          serviceName: `gilmore-guitars-service-${stage}`,
          metricNamespace: `gilmore-guitars-${stage}`,
          logLevel: 'DEBUG',
        },
        // ephemeral environments deploy to the develop account
        env: { account: accounts[Stage.develop], region },
        stateless: {
          memorySize: 512,
          timeoutSeconds: 10,
          maxRetryAttempts: 3,
          maxEventAgeSeconds: 3600,
        },
        stateful: {
          tableName: `gilmore-guitars-orders-${stage}`,
          eventBusName: `gilmore-guitars-orders-${stage}`,
          timestampToleranceInSeconds: 300,
        },
      };
  }
};

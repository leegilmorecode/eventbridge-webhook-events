#!/usr/bin/env node

import * as cdk from 'aws-cdk-lib';

import { getEnvironmentConfig } from '../app-config';
import { GuitarShopServiceStatefulStack } from '../stateful/stateful';
import { GuitarShopServiceStatelessStack } from '../stateless/stateless';
import { getStage } from '../utils';

const stage = getStage(process.env.STAGE as string);
if (!stage) {
  throw new Error('STAGE must be set (i.e. STAGE=develop)');
}

const appConfig = getEnvironmentConfig(stage);

const app = new cdk.App();

const statefulStack = new GuitarShopServiceStatefulStack(
  app,
  `GuitarShopServiceStatefulStack${stage}`,
  {
    env: appConfig.env,
    stateful: appConfig.stateful,
    shared: appConfig.shared,
    stackName: `gilmore-guitars-service-${stage}-stateful`,
  },
);

new GuitarShopServiceStatelessStack(
  app,
  `GuitarShopServiceStatelessStack${stage}`,
  {
    env: appConfig.env,
    stateless: appConfig.stateless,
    stateful: appConfig.stateful,
    shared: appConfig.shared,
    table: statefulStack.table,
    eventBusArn: statefulStack.eventBusArn,
    analyticsQueue: statefulStack.analyticsQueue,
    deadLetterQueue: statefulStack.deadLetterQueue,
    stackName: `gilmore-guitars-service-${stage}-stateless`,
  },
);

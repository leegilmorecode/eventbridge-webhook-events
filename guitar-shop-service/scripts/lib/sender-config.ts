import { existsSync, readFileSync } from 'node:fs';

import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';

import { Region } from '../../types';

type Outputs = Record<string, Record<string, string>>;

export interface StackOutputs {
  webhookUrl: string;
  signingSecretArn: string;
  // the region the stacks were deployed to
  region: string;
}

/**
 * Reads the stateful stack outputs from the cdk-outputs.json file that the deploy creates.
 */
export function getStackOutputs(): StackOutputs {
  if (!existsSync('cdk-outputs.json')) {
    throw new Error('deploy first to create cdk-outputs.json');
  }

  const outputs: Outputs = JSON.parse(readFileSync('cdk-outputs.json', 'utf8'));
  const stack = Object.values(outputs).find((o) => o.WebhookUrl);
  if (!stack) throw new Error('no WebhookUrl found in cdk-outputs.json');

  // the scripts call the region we deployed to (taken from the secret's arn, i.e.
  // arn:aws:secretsmanager:<region>:...), defaulting to dublin like our app config, so
  // they don't need a region in the aws profile
  const region = stack.SigningSecretArn?.split(':')[3] || Region.dublin;

  return {
    webhookUrl: stack.WebhookUrl,
    signingSecretArn: stack.SigningSecretArn,
    region,
  };
}

/**
 * Gets the secret our ecommerce platform signs its webhooks with from secrets manager.
 */
export async function getSigningSecret(
  secretArn: string,
  region: string,
): Promise<string> {
  const client = new SecretsManagerClient({ region });
  const { SecretString } = await client.send(
    new GetSecretValueCommand({ SecretId: secretArn }),
  );
  if (!SecretString) throw new Error('the signing secret has no value');

  return SecretString;
}

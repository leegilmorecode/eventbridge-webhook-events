// webhook events are available wherever the new custom event bus is available,
// so check the region you pick supports the custom event bus before deploying
export enum Region {
  dublin = 'eu-west-1',
  london = 'eu-west-2',
  virginia = 'us-east-1',
  ohio = 'us-east-2',
  oregon = 'us-west-2',
}

export enum Stage {
  develop = 'develop',
  staging = 'staging',
  prod = 'prod',
  test = 'test',
}

type ConfigSchema = {
  stage: string;
  tableName: string;
  region: string;
};

const schema: Record<keyof ConfigSchema, { env: string; default: string }> = {
  stage: { env: 'STAGE', default: 'local' },
  tableName: { env: 'TABLE_NAME', default: '' },
  // lambda sets AWS_REGION for us
  region: { env: 'AWS_REGION', default: 'eu-west-1' },
};

const loaded: ConfigSchema = Object.entries(schema).reduce(
  (acc, [key, { env, default: def }]) => {
    acc[key as keyof ConfigSchema] = process.env[env] ?? def;
    return acc;
  },
  {} as ConfigSchema,
);

class Config {
  private values: ConfigSchema;
  constructor(values: ConfigSchema) {
    this.values = values;
  }
  get<K extends keyof ConfigSchema>(key: K): ConfigSchema[K] {
    if (!(key in this.values)) {
      throw new Error(`Unknown config key: ${String(key)}`);
    }
    return this.values[key];
  }
}

export const config = new Config(loaded);

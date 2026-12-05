import type { fulfilmentSchema } from '@schemas/fulfilment';
import type { z } from 'zod';

// the fulfilment entity as stored in dynamodb
export type Fulfilment = z.infer<typeof fulfilmentSchema>;

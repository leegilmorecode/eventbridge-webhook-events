import { z } from 'zod';

// Data keeps its json type, so a json webhook body arrives as an object. we also accept
// it as a json string, so the handler doesn't depend on how the body is passed through
const parseJsonString = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value; // leave it for the schema to reject
  }
};

/**
 * The event a subscriber delivers with the WITH_METADATA transformer:
 * - Data is the raw webhook body (there's no source or detail-type envelope)
 * - Metadata holds the http headers the event source copies (lowercased)
 * - SystemMetadata holds eventbridge's own fields (i.e. aws:EventId)
 */
export const webhookEventSchema = <T extends z.ZodType>(dataSchema: T) =>
  z.object({
    Data: z.preprocess(parseJsonString, dataSchema),
    Metadata: z.object({
      'webhook-id': z.string().min(1),
    }),
    SystemMetadata: z.record(z.string(), z.string()).optional(),
  });

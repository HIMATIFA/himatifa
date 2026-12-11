import { z } from '@/lib/zod'
import { DEVICES } from '@/lib/analytics/page-view'

const uuid = z.uuid()

export const pageViewPayloadSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('view'),
        path: z.string().max(400),
        title: z.string().max(400).optional(),
        referrer: z.string().max(120).nullable().optional(),
        device: z.enum(DEVICES),
        visitorId: uuid,
        sessionId: uuid,
    }),
    z.object({
        type: z.literal('duration'),
        viewId: uuid,
        visitorId: uuid,
        seconds: z.number().int().min(0).max(24 * 60 * 60),
    }),
])
export type PageViewPayload = z.infer<typeof pageViewPayloadSchema>

import { Prisma } from '@prisma/client';
import {db as prisma} from '../../core/db.ts'; // Change to `{ prisma }` if core/db.ts uses a named export
import { registerBatchChannelWorker } from '../../core/kafka/kafka.consumer.js';
import { KAFKA_TOPICS, NotificationEvent } from '../../../../../shared/types.js';

// helper fun to add data in DLQ
function mapEventToRow(event: NotificationEvent): Prisma.NotificationCreateManyInput {
    const { recipient, createdAt, metadata, retryCount, ...dbFields } = event;
    return {
        ...dbFields,
        retryCount: retryCount ?? 0,
        metadata: (metadata as Prisma.InputJsonValue) ?? undefined,
        createdAt: new Date(createdAt),
        status: 'PENDING',
    };
}

async function processInAppBatch(
    events: NotificationEvent[]
): Promise<NotificationEvent[]> {
    const rows = events.map(mapEventToRow);

    try {
        // fast path : insert the whole Kafka batch in ONE PostgreSQL query
        const result = await prisma.notification.createMany({
            data: rows,
            skipDuplicates: true, // uses @@unique([projectId, eventId]) automatically
        }); 

        console.log(
            `[In-App Batch] Saved ${result.count}/${events.length} notifications (duplicates skipped)`
        );
        return [];
    } catch (batchErr) {
        console.warn(
            `[In-App Batch] Bulk insert failed (${events.length} rows), isolating bad rows...`
        );
        // SAFE FALLBACK: Save valid rows 1-by-1 and return only bad rows for DLQ
        const failedEvents: NotificationEvent[] = [];

        for (const event of events) {
            try {
                await prisma.notification.create({
                    data: mapEventToRow(event),
                });
            } catch (rowErr) {
                if (
                    rowErr instanceof Prisma.PrismaClientKnownRequestError &&
                    rowErr.code === 'P2002'
                ) {
                    continue; // Duplicate — safely ignore
                }
                console.error(`[In-App Fallback] Permanent failure eventId=${event.eventId}:`, rowErr);
                failedEvents.push(event);
            }
        }
        return failedEvents;
    }
}

export async function startNotificationWorkers(): Promise<void> {
    await registerBatchChannelWorker(
        'kernel-in-app-workers',
        KAFKA_TOPICS.IN_APP,
        processInAppBatch
    );
}
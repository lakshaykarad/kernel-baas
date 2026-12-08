import { Consumer, Kafka } from 'kafkajs';
import { kafka } from './kafka.client.js';
import { publishNotificationBatch } from './kafka.producer.js';
import { KAFKA_TOPICS, NotificationChannel, NotificationEvent } from '../../../../../shared/types.js';
import type { FailureMetadata } from '../../../../../shared/types.ts'
import { buildFailureMetadata } from './utils/errors.js';
import events from 'events';
import en from 'zod/v4/locales/en.cjs';

const activeConsumers: Consumer[] = [];

// Processes one message at a time (1 by 1) 
export async function registerChannelWorker(
    groupId: string,
    topic: string,
    handler: (event: NotificationEvent) => Promise<void>
): Promise<void> {
    const consumer = kafka.consumer({ groupId });
    await consumer.connect();
    await consumer.subscribe({ topic, fromBeginning: true });

    await consumer.run({
        eachMessage: async ({ message }) => {
            if (!message.value) return;
            const event: NotificationEvent = JSON.parse(message.value.toString());
            try {
                await handler(event);
            } catch (err) {
                const retries = (event.retryCount ?? 0) + 1;
                console.error(
                    `[Worker Error] topic= ${topic} eventId = ${event.eventId} attempt = ${retries}`, err
                );

                if (retries >= 2) {
                    // Move to DLQ (Dead Letter Queue)
                    await publishNotificationBatch(KAFKA_TOPICS.DLQ, [
                        {
                            ...event, retryCount: retries,
                            _failure: buildFailureMetadata(err, topic),
                        },
                    ]);
                }else{
                    await publishNotificationBatch(topic, [
                        {...event, retryCount: retries}
                    ]);
                }
            }
        }
    });

    activeConsumers.push(consumer);
    console.log(`Kafka Consumer] Group "${groupId}" listening on "${topic}"`)
}
 

const DB_CHUNK_SIZE = 1500;

export async function registerBatchChannelWorker(
    groupId: string,
    topic: string,
    handler: (events: NotificationEvent[]) => Promise<NotificationEvent[]>
): Promise<void> {
    const consumer = kafka.consumer({
        groupId,
        sessionTimeout: 60000,    // wait 60s for worker don't assume it crashed 
        heartbeatInterval: 3000,  // send alive res in every 3 seconds
    });
    await consumer.connect();
    await consumer.subscribe({ topic, fromBeginning: true });

    await consumer.run({
        eachBatchAutoResolve: false,
        eachBatch: async ({ batch, resolveOffset, heartbeat, isRunning, isStale }) => {
            if (!isRunning() || isStale()) return;

            // Process in 1,500-row chunks instead of one giant 25,000-row SQL query
            for (let i = 0; i < batch.messages.length; i += DB_CHUNK_SIZE) {
                if (!isRunning() || isStale()) break;

                const slice = batch.messages.slice(i, i + DB_CHUNK_SIZE);
                const events: NotificationEvent[] = [];

                for (const message of slice) {
                    if (!message.value) continue;
                    try {
                        events.push(JSON.parse(message.value.toString()));
                    } catch (parseErr) {
                        console.error(`[Batch Worker] Corrupt JSON skipped:`, parseErr);
                    }
                }

                if (events.length > 0) {
                    const failedEvents = await handler(events);
                    if (failedEvents.length > 0) {
                        await publishNotificationBatch(
                            KAFKA_TOPICS.DLQ,
                            failedEvents.map((ev) => ({
                                ...ev,
                                retryCount: (ev.retryCount ?? 0) + 1,
                                _failure: buildFailureMetadata(
                                    new Error('Batch fallback insert failed'),
                                    topic
                                ),
                            }))
                        );
                    }
                }

                // Commit offset and send heartbeat after EVERY 1,500 rows
                const lastInSlice = slice[slice.length - 1];
                if (lastInSlice) resolveOffset(lastInSlice.offset);
                await heartbeat();
            }
        },
    });

    activeConsumers.push(consumer);
    console.log(`[Kafka Batch Consumer] Group "${groupId}" listening on "${topic}"`);
}
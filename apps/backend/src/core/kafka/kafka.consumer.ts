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


export async function registerBatchChannelWorker(
    groupId: string,
    topic : string,
    handler : (events : NotificationEvent[]) => Promise<NotificationEvent[]>
) : Promise<void> {
    const consumer = kafka.consumer({groupId});
    await consumer.connect();
    await consumer.subscribe({topic, fromBeginning: true});

    await consumer.run({
        eachBatchAutoResolve: false,
        eachBatch: async({
            batch,resolveOffset,heartbeat,isRunning,isStale
        }) => {
            if (!isRunning() || isStale()) return;

            const events : NotificationEvent[] = [];

            for(const message of batch.messages){
                if (!message.value) continue;
                try{
                    events.push(JSON.parse(message.value.toString()));
                }catch(err){
                    console.log(`[Batch Worker] Corrupt JSON skipped: `, err);
                }
            }
            
            if(events.length > 0){
                const failEvents = await handler(events);
                if (failEvents.length > 0) {
                    await publishNotificationBatch(
                        KAFKA_TOPICS.DLQ,
                        failEvents.map((ev) => ({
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

            const lastMessage = batch.messages[batch.messages.length - 1];
            if (lastMessage) {
                resolveOffset(lastMessage.offset);
            }

            await heartbeat();

        },
    });

    activeConsumers.push(consumer);
    console.log(`[Kafka Batch Consumer] Group "${groupId}" listening on "${topic}"`);
}
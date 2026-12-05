import { Prisma } from '@prisma/client';
import { db as prisma } from '../../core/db.ts';
import { kafka } from '../../core/kafka/kafka.client.ts';
import { classifySmtpError } from '../../core/kafka/utils/errors.ts';
import { mailTransporter } from '../../core/mail/mail.transporter.ts';
import { KAFKA_TOPICS, NotificationEvent } from '../../../../../shared/types.ts';
import { publishNotificationBatch } from '../../core/kafka/kafka.producer.ts';


const RETRY_DELAYS_MS = [2000, 5000];
const FROM_ADDRESS = process.env.SMTP_FROM || 'KERNEL BaaS <no-reply@kernel.local>';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function sendToDlq(
    event: NotificationEvent,
    retryCount: number,
    reason: string,
    category: string
): Promise<void> {
    await publishNotificationBatch(KAFKA_TOPICS.DLQ, [
        {
            ...event,
            retryCount,
            metadata: {
                ...(event.metadata ?? {}),
                dlqReason: reason,
                dqlCategory: category,
                failedAt: Date.now(),
            },
        },
    ]);
}


async function processEmailEvent(event: NotificationEvent): Promise<void> {

    let notificationId: string; // safe call (Idempotency) 

    try {
        const created = await prisma.notification.create({
            data: {
                eventId: event.eventId,
                projectId: event.projectId,
                userId: event.userId,
                channel: 'EMAIL',
                priority: event.priority,
                status: 'PENDING',
                title: event.title ?? null,
                body: event.body,
                metadata: (event.metadata as Prisma.InputJsonValue) ?? Prisma.JsonNull,
                retryCount: 0,
                createdAt: new Date(event.createdAt),
            },
            select: { id: true },
        });
        notificationId = created.id;
    } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            console.log(`[EMAIL WORKER] duplicate skipped eventId = ${event.eventId}`);
            return;
        }
        throw err;
    }

    // Finding if the user delete his account while sending the mail. 
    // no need to use due to double trip problem.
    const user = await prisma.user.findFirst({
        where: { id: event.userId, projectId: event.projectId },
        select: { id: true, email: true },
    });

    const targetEmail = event.recipient || user?.email;

    if (!user || !targetEmail) {
        const reason = !user ? 'USER_DELETED' : 'MISSING_EMAIL_ADDRESS';
        await prisma.notification.update({
            where: { id: notificationId },
            data: { status: 'FAILED', errorReason: reason },
        });
        await sendToDlq(event, 0, reason, 'PERMANENT');
        console.warn(`[Email Worker] Permanent abort (${reason}) eventId=${event.eventId}`);
        return;
    }
    
    let lastReason = '';
    let lastCategory = 'TRANSIENT';
    let attemptsUsed = 0;
    for(let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++){
        attemptsUsed = attempt;

        try{
            // Send email
            await mailTransporter.sendMail({
                from : FROM_ADDRESS,
                to: targetEmail,
                subject: event.title || 'Notification from Kernel',
                text: event.body,
            });
            
            // update notification status
            await prisma.notification.update({
                where: {id : notificationId},
                data:{
                    status: 'DELIVERED',
                    deliveredAt: new Date(),
                    retryCount: attempt,
                },
            });

            console.log(`[Email Worker] Delivered to ${targetEmail} (attempt ${attempt + 1})`);
            return;
        }catch(err){
            const classified = classifySmtpError(err);
            lastReason = classified.reason;
            lastCategory = classified.category;  
            
            console.error(
                `[Error Worker] ${classified.category} error on attempt ${attempt + 1} (${targetEmail} : ${classified.reason})`
            )

            if(classified.category === 'PERMANENT') break;

            if(attempt< RETRY_DELAYS_MS.length) {
                await sleep(RETRY_DELAYS_MS[attempt]);
            }
        }
    }


    await prisma.notification.update({
        where: {id : notificationId},
        data: {
            status : 'FAILED',
            retryCount: attemptsUsed,
            errorReason: lastReason.slice(0,500),
        }
    });

    await sendToDlq(event, attemptsUsed, lastReason, lastCategory);

    console.warn(`[Email Worker] Routed to DLQ eventId=${event.eventId}`);

}


export async function startEmailWorker() {
    const consumer = kafka.consumer({
        groupId: 'kernel-email-workers'
    });
    await consumer.connect();
    await consumer.subscribe({
        topic: KAFKA_TOPICS.EMAIL, fromBeginning: true
    });

    await consumer.run({
    eachMessage: async ({ message }) => {
      if (!message.value) return;
      const event: NotificationEvent = JSON.parse(message.value.toString());
      await processEmailEvent(event);
    },
    });

    console.log(`[Email Worker] Listening on "${KAFKA_TOPICS.EMAIL}"`);

    return consumer;

}
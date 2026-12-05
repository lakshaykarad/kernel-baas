import 'dotenv/config';
import {db as prisma} from './core/db.ts';
import { initKafkaTopics } from './core/kafka/kafka.admin.ts';
import { connectKafkaProducer } from './core/kafka/kafka.producer.ts';
import { mailTransporter, verifyMailConnection } from './core/mail/mail.transporter.ts';
import { startEmailWorker } from './modules/notification/email.worker.ts';
import { startNotificationWorkers } from './modules/notification/notification.worker.ts';

async function startWorkerProcess() : Promise<void> {
  console.log('⚙️ Starting Kernel Notification Worker Process...');

  await initKafkaTopics();
  await connectKafkaProducer();
  
  // verify 
  await verifyMailConnection().catch((err) => {
    console.warn(`[Mail] SMTP verify failed on boot (woker will still start): `, err.message);
  });

  const emailConsumer = await startEmailWorker();
  await startNotificationWorkers();

  const shutdown = async  (signal : string) => {
    console.log(`\n [Worker] Received ${signal}. Shutting down cleanly...`);
    await emailConsumer.disconnect();
    mailTransporter.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on(`SIGINT`, () => shutdown( `SIGINT`));
  process.on(`SIGTERM`, () => shutdown( `SIGTERM`));

}


startWorkerProcess().catch((err) => {
  console.error( `[Worker Process Fatal Error]:`, err);
  process.exit(1);
});
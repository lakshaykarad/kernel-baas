import {Kafka, logLevel} from 'kafkajs'

export const kafka = new Kafka({
    clientId: 'kernel-baas-engine',
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092,localhost:9094,localhost:9096').split(','),
    logLevel: logLevel.WARN,
    retry:{
        initialRetryTime: 300,
        retries: 8,
    }
});
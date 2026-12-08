# Kernel Notification Service

The Notification Service is the core messaging engine inside Kernel. It handles both single transactional notifications and large bulk blasts across multiple channels without blocking the main HTTP API.

## What Is Built vs. Provisioned

Kernel defines 5 Kafka topics in `shared/types.ts` so every delivery channel stays isolated:

| Kafka Topic | Channel | Status | Details |
| --- | --- | --- | --- |
| `notify.in_app` | In-App | Completed | Batch worker (`eachBatch`) writing to PostgreSQL with duplicate skipping. Read/list endpoints are ready. |
| `notify.email` | Email | Completed (Local SMTP) | Worker with SMTP pooling, 50 msg/sec rate limit, retry classification, tested via Mailpit. |
| `notify.dlq` | Dead Letter Queue | Completed | Captures permanent failures and exhausted retries with `_failure` error metadata. |
| `notify.sms` | SMS | Topic Provisioned | Topic and types defined; SMS provider worker planned. |
| `notify.whatsapp` | WhatsApp | Topic Provisioned | Topic and types defined; WhatsApp Business worker planned. |

## API Endpoints

- `POST /api/v1/notifications/send` — Send a single notification.
- `POST /api/v1/notifications/blast` — Trigger an async cursor-based bulk blast to all project users.
- `GET /api/v1/notifications` — Fetch a user's In-App notification feed.
- `PATCH /api/v1/notifications/:id/read` — Mark an In-App notification as read.

## Architecture & Delivery Flow

```text
API Request (Single / Bulk Blast)
        │
        │  1. Validate project, user, channel & Redis rate limit
        │  2. Attach deterministic eventId (blastId:userId for blasts)
        ▼
  Kafka Producer (Idempotent)
        │
        ├──► notify.in_app   ──► In-App Batch Worker ──► PostgreSQL (createMany + skipDuplicates)
        ├──► notify.email    ──► Email Worker        ──► SMTP (Mailpit) + PostgreSQL Status
        ├──► notify.sms      ──► (Planned Worker)
        ├──► notify.whatsapp ──► (Planned Worker)
        │
        └──► notify.dlq      ◄── Permanent failures / exhausted retries
```

## How Reliability Is Handled

- **Duplicate Protection:** Bulk events use a composite `eventId` (`blastId:userId`) backed by a unique `(projectId, eventId)` constraint in PostgreSQL. In-App writes use `createMany({ skipDuplicates: true })`, and Email checks for duplicates before sending.
- **Dead Letter Queue (`notify.dlq`):** If a message fails permanently or runs out of retries, it is sent to `notify.dlq` with the error message, original topic, and timestamp so it never blocks the main queue.
- **Status Tracking:** Every notification tracks `status` (`PENDING`, `DELIVERED`, `READ`, `FAILED`), `retryCount`, and `errorReason`.
- **Rate Limiting:** Redis Lua scripts enforce atomic fixed-window and sliding-window limits on incoming requests, while the Email worker enforces a 50-messages/sec SMTP cap.

## Load Testing & Benchmark Results

All tests were run locally on a single machine (Ryzen 5 5600H, 6 cores, 24 GB RAM) running Dockerized Kafka, PostgreSQL, Redis, and Mailpit—totaling 3,913,024 notifications across 12 runs.

### 1. Multi-Broker In-App Blast (2,009,000 Users)

Blast ID: `0a8c793e-ae88-4920-b6d2-7a0c8c33ca9e` (Multi-broker Docker Kafka)

| Target Users | Completed | Pending | Failed / DLQ | API Enqueue | Total E2E | Throughput | Avg Latency | p95 Latency |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2,009,000 | 2,009,000 (100%) | 0 | 0 | 234.10 s | 642.40 s | 3,127 /sec | 199.59 s | 368.81 s |

### 2. Single-Broker In-App Scaling (10k → 1M Users)

Total across 7 runs: 1,890,021 notifications, 0 lost, 0 DLQ failures.

| Blast Size | API Enqueue | Total E2E | Throughput | Avg Latency | p95 Latency | Failed / DLQ |
| --- | --- | --- | --- | --- | --- | --- |
| 10,003 | 0.92 s | 1.74 s | 5,755 /sec | 0.57 s | 0.93 s | 0 |
| 30,003 | 2.46 s | 4.94 s | 6,072 /sec | 1.50 s | 3.02 s | 0 |
| 50,003 | 3.81 s | 8.09 s | 6,182 /sec | 2.23 s | 4.50 s | 0 |
| 100,003 | 7.76 s | 15.32 s | 6,528 /sec | 4.25 s | 8.38 s | 0 |
| 200,003 | 16.10 s | 33.02 s | 6,056 /sec | 9.44 s | 19.55 s | 0 |
| 500,003 | 42.68 s | 139.34 s | 3,588 /sec | 38.82 s | 92.46 s | 0 |
| 1,000,003 | 141.14 s | 438.42 s | 2,281 /sec | 117.40 s | 286.31 s | 0 |

### 3. Single-Broker Email Blasts (1k → 9k Users)

Total across 3 runs: 14,000 emails, 0 pending, 0 failures.

| Blast Size | Delivered | API Enqueue | Total E2E | Throughput | Failed / DLQ |
| --- | --- | --- | --- | --- | --- |
| 1,000 | 1,000 | 0.00 s | 51.42 s | 19.45 /sec | 0 |
| 4,000 | 4,000 | 0.32 s | 202.85 s | 19.72 /sec | 0 |
| 9,000 | 9,000 | 0.67 s | 472.03 s | 19.07 /sec | 0 |

## Key Bottlenecks Learned

1. **Large DB Writes at 1M Scale:** Up to 100k users, PostgreSQL inserts stayed fast (peaking at 6,528/sec). At 500k–1M on a single broker, large batch inserts kept the worker busy long enough to trigger KafkaJS session timeouts and rebalances. No data was duplicated or lost thanks to `skipDuplicates`, but tail latency (p95) rose sharply.
2. **Sequential Email Processing:** Queuing 9,000 emails into Kafka took only 0.67s, proving the API is fully decoupled. The worker stayed flat at ~19.5 emails/sec because each message waited ~51 ms for sequential SMTP + DB updates.

## Future Improvements

1. **Real Email Providers:** Swap local Mailpit SMTP for real providers (Resend, SendGrid, or AWS SES) so projects can send real emails with custom templates.
2. **SMS & WhatsApp Business Channels:** Build the workers for the already-provisioned `notify.sms` (Twilio / MSG91) and `notify.whatsapp` (WhatsApp Business API) topics.
3. **Real-Time In-App Push (WebSockets):** Connect the existing Redis presence sets and `kernel:realtime:events` Pub/Sub channel to a WebSocket/Socket.IO server so users get In-App notifications instantly without polling.
4. **Worker Scaling & Smaller DB Chunks:** Run multiple worker instances across partitions and tune batch-slice sizes with frequent `heartbeat()` calls to cut p95 latency at 1M+ scale.
5. **DLQ Chaos Testing:** Simulate SMTP/DB outages mid-blast to verify retry backoff and automatic `notify.dlq` routing end-to-end.
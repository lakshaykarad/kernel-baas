# Kernel

**Kernel** is a multi-tenant, Firebase-style Backend-as-a-Service (BaaS) platform built to handle application messaging and real-time communication.

Right now, the main working module is the **Notification Service** (In-App and Email), backed by a React developer dashboard, Express/TypeScript API, PostgreSQL, Apache Kafka, Redis, Docker, and GitHub Actions CI/CD.

![Kernel Dashboard](image.png)

## What Kernel Does Today

* **Multi-Tenant Platform:** Separate admins, projects, hashed API keys (shown once at creation), and project-scoped users—so the same email or phone can exist in different projects without conflict.
* **Authentication:** Super-admin setup, developer registration, `bcrypt` password hashing, and JWT auth (15-minute access tokens + 7-day refresh sessions).
* **Notification Service (Core Module):** Async single sends and cursor-based bulk blasts using a fan-out architecture over Apache Kafka.
  * 👉 **Full architecture, 5 Kafka topics, and benchmark report:** [`docs\notification_service.md`](docs\notification_service.md)
* **Redis Rate Limiting & Realtime Helpers:** Atomic Lua-script rate limiting (fixed and sliding window), plus project-scoped online presence sets and Redis Pub/Sub envelopes ready for future real-time features.
* **Developer Dashboard:** React + Vite + Tailwind UI to manage projects, users, single/bulk sends, health checks, and API logs.
* **Docker & CI/CD:** Multi-stage `node:22-slim` Docker image (runs both API and Worker) with separated GitHub Actions workflows (`ci.yml` for checks, `cd.yml` for GHCR image publishing).

## High-Level Architecture

<!-- Optional: Replace or pair this ASCII diagram with an exported diagram image -->
<!-- ![Kernel System Architecture](docs/assets/kernel-architecture.png) -->

```text
React Dashboard / Client App
            │
            │  HTTP / JSON (JWT or API Key)
            ▼
      Express API  ◄────►  Redis (Rate Limits, Presence, Pub/Sub)
            │
            ├──► PostgreSQL / Prisma (Projects, Users, Auth, Status)
            │
            │  Fan-out events (single or bulk cursor stream)
            ▼
      Apache Kafka (5 Channel Topics)
            ├──► In-App Worker ──► PostgreSQL (Batch Insert)
            ├──► Email Worker  ──► SMTP (Mailpit) + PostgreSQL
            └──► DLQ Topic     ◄── Failed / Exhausted Events
```

1. A client or dashboard sends a request to the Express API.
2. Redis checks rate limits, and PostgreSQL validates the project and target users.
3. For notifications, the API fans out events into channel-specific Kafka topics so the HTTP request returns quickly.
4. Background workers consume those events, deliver them, and update status in PostgreSQL.

## Scale & Reliability Highlights

We load-tested the Notification Service locally across **3.91M+ notifications** (12 runs) to find real bottlenecks:

* **2,009,000-user In-App blast (Multi-Broker Docker Kafka):** 100% completed at **3,127 events/sec** with **0 pending** and **0 DLQ failures**.
* **100k–1M In-App scaling (Single Broker):** Peaked at **6,528 events/sec** (100k scale) and exposed PostgreSQL batch-write and Kafka heartbeat bottlenecks at 1M scale.
* **14,000 Email blasts (1k / 4k / 9k):** Queued 9,000 events in **0.67s** and delivered steadily at **~19.5 emails/sec** with **0 failures**.
* **Zero Duplicates:** Composite unique `eventId` keys (`blastId:userId`) + `skipDuplicates` kept database writes safe even during Kafka consumer rebalances.

See all tables, latencies, and lessons learned in [`docs/notification_services.md`](docs/notification_services.md).

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend & API** | Node.js 22, Express 5, TypeScript, Zod |
| **Database & ORM** | PostgreSQL, Prisma 6 |
| **Messaging & Cache** | Apache Kafka (KRaft), KafkaJS, Redis (`ioredis`) |
| **Email (Local Test)** | Nodemailer, Mailpit |
| **Dashboard** | React 19, Vite, TypeScript, Tailwind CSS |
| **DevOps & CI/CD** | Docker, Docker Compose, GitHub Actions, GHCR |

## Repository Structure

```text
Kernel/
├── apps/
│   ├── backend/            # Express API, Kafka workers, Prisma schema, Dockerfile
│   └── dashboard/          # React + Vite admin dashboard
├── shared/                 # Shared TypeScript types & Kafka topic constants
├── docs/
│   └── notification_services.md  # Notification Service deep dive & benchmarks
├── .github/workflows/
│   ├── ci.yml              # Typecheck, Prisma validate, backend & dashboard build
│   └── cd.yml              # Post-CI Docker build & push to GHCR
└── docker-compose.yml      # Local Kafka, Kafka UI, Redis, Mailpit
```

## Local Setup

### Prerequisites
* Node.js 22, npm, PostgreSQL, and Docker Desktop.

### 1. Start Infrastructure
```bash
docker compose up -d
```
Starts Kafka (`9092`), Kafka UI (`8080`), Redis (`6379`), Mailpit SMTP (`1025`), and Mailpit UI (`8025`).

### 2. Configure Environment
Create `apps/backend/.env`:
```dotenv
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/DATABASE"
REDIS_URL="redis://localhost:6379"
KAFKA_BROKERS="localhost:9092"
JWT_ACCESS_SECRET="replace-with-a-long-random-secret"
JWT_REFRESH_SECRET="replace-with-a-different-long-random-secret"
NODE_ENV="development"
SMTP_HOST="localhost"
SMTP_PORT="1025"
SMTP_FROM="Kernel <no-reply@kernel.local>"
```

### 3. Install, Migrate & Seed
```bash
npm ci
cd apps/backend
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
```

### 4. Run Backend & Dashboard
From the repository root:
```bash
npm run dev:all -w backend
npm run dev -w dashboard
```
* **API:** `http://localhost:8000` (`GET /health`, `GET /api/health`)
* **Dashboard:** `http://localhost:5173`

## CI/CD Pipeline

* **CI (`ci.yml`):** Runs on every push and PR to `main` (Node 22). Validates `shared/` types, Prisma schema, backend build, and dashboard build.
* **CD (`cd.yml`):** Triggers only after CI passes on `main` (or manual dispatch). Builds the multi-stage backend Docker image and pushes `latest` and `<commit-sha>` tags to GitHub Container Registry (`ghcr.io`).

## Future Roadmap

1. **Real-Time Chat Module:** Add a WebSocket / Socket.IO gateway on top of the existing Redis presence sets and `kernel:realtime:events` Pub/Sub channel for 1-on-1 and group chat.
2. **Complete Notification Channels:** Integrate real email providers (Resend / AWS SES), SMS (Twilio / MSG91), WhatsApp Business, and WebSocket push for In-App notifications.
3. **Client SDK (`sdk/`):** Lightweight JS/TS package so external apps can plug into Kernel's notifications and chat easily.
4. **Automated Tests:** Add unit and integration tests (Vitest) into `ci.yml`.
# QueueSmith

> **Developer-First Background Job Queue Linter, Dead-Letter Queue (DLQ) & Poison-Pill Simulator with Embedded Bento Grid Studio**  
> Built with **zero external runtime dependencies** in TypeScript & Node.js.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript: 5.7](https://img.shields.io/badge/TypeScript-5.7-3178C6.svg)](https://www.typescriptlang.org/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-10b981.svg)](package.json)
[![Author](https://img.shields.io/badge/Architect-Jatin%20Sharma-f59e0b.svg)](https://jatinsh.netlify.app/)

---

## Why QueueSmith?

Background job queues (BullMQ, AWS SQS, RabbitMQ) silently fail in production due to missing Dead-Letter Queues, visibility timeouts shorter than `p99` job latency, fixed-delay retry storms, and monolithic worker starvation. **QueueSmith** audits queue configurations, simulates poison-pill failures, and generates hardened worker configs before incidents hit production.

- **12 Deterministic Queue Rules (`QS-001`–`QS-012`):** Audits DLQ isolation, visibility-timeout vs `p99` safety margins, idempotent handlers, exponential backoff + jitter, workload isolation, and payload claim-check limits.
- **Poison-Pill & Visibility Simulator:** Compare `poison-pill-storm`, `visibility-mismatch`, and `hardened-dlq-isolation` across 120 jobs.
- **Hardened BullMQ Codegen & Config Diff:** Generates production-ready TypeScript worker configs with `lockDuration` and exponential backoff.
- **Embedded Bento Grid Studio (`Port 7474`):** Dark-mode glassmorphic UI with Circular SVG Health Gauge, Diagnostics, Simulator, and JSON export.

---

## Installation & Quickstart

```bash
git clone https://github.com/raghav1924/queuesmith.git
cd queuesmith
npm install
npm test
```

### Launch the Bento Grid Studio

```bash
npm run studio
# Live at http://localhost:7474
```

### CLI Usage

```bash
node dist/cli.js presets
node dist/cli.js audit monolith-events-queue --fail-under 80
node dist/cli.js simulate hardened-dlq-isolation
```

---

## License

MIT License. Crafted by **[Jatin Sharma](https://jatinsh.netlify.app/)**.

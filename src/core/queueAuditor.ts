/**
 * QueueSmith 12-Rule Distributed Queue & DLQ Linter
 * Author: Jatin Sharma (https://jatinsh.netlify.app/)
 */

import { QueueAuditReport, QueueConfig, QueueFinding, Severity } from '../types.js';

const SEVERITY_PENALTY: Record<Severity, number> = {
  critical: 24,
  high: 14,
  medium: 8,
  low: 4
};

function computeGrade(score: number): QueueAuditReport['grade'] {
  if (score >= 93) return 'A+';
  if (score >= 82) return 'A';
  if (score >= 68) return 'B';
  if (score >= 50) return 'C';
  return 'F';
}

export class QueueAuditor {
  static getBuiltInConfigs(): QueueConfig[] {
    return [
      {
        name: 'monolith-events-queue',
        provider: 'bullmq',
        concurrency: 80,
        maxAttempts: 25,
        backoffType: 'fixed',
        backoffDelayMs: 100,
        jitterEnabled: false,
        visibilityTimeoutMs: 5000,
        p99ProcessingMs: 8500,
        dlqEnabled: false,
        dlqAlertThreshold: 0,
        mixedWorkload: true,
        idempotentHandler: false,
        payloadLimitKb: 1024
      },
      {
        name: 'sqs-invoice-pdf-worker',
        provider: 'sqs',
        concurrency: 10,
        maxAttempts: 4,
        backoffType: 'exponential',
        backoffDelayMs: 1500,
        jitterEnabled: false,
        visibilityTimeoutMs: 12000,
        p99ProcessingMs: 14000,
        dlqEnabled: true,
        dlqAlertThreshold: 0,
        mixedWorkload: false,
        idempotentHandler: false,
        payloadLimitKb: 256
      },
      {
        name: 'payments-settlement-queue',
        provider: 'bullmq',
        concurrency: 12,
        maxAttempts: 5,
        backoffType: 'exponential',
        backoffDelayMs: 1000,
        jitterEnabled: true,
        visibilityTimeoutMs: 30000,
        p99ProcessingMs: 4200,
        dlqEnabled: true,
        dlqAlertThreshold: 10,
        mixedWorkload: false,
        idempotentHandler: true,
        payloadLimitKb: 64
      }
    ];
  }

  static parseConfig(raw: string): QueueConfig {
    const parsed = JSON.parse(raw) as Partial<QueueConfig>;
    return {
      name: parsed.name || 'custom-queue',
      provider: parsed.provider === 'sqs' || parsed.provider === 'rabbitmq' ? parsed.provider : 'bullmq',
      concurrency: Number(parsed.concurrency) || 5,
      maxAttempts: Number(parsed.maxAttempts) ?? 3,
      backoffType: parsed.backoffType === 'fixed' ? 'fixed' : 'exponential',
      backoffDelayMs: Number(parsed.backoffDelayMs) ?? 1000,
      jitterEnabled: Boolean(parsed.jitterEnabled),
      visibilityTimeoutMs: Number(parsed.visibilityTimeoutMs) || 30000,
      p99ProcessingMs: Number(parsed.p99ProcessingMs) || 5000,
      dlqEnabled: Boolean(parsed.dlqEnabled),
      dlqAlertThreshold: Number(parsed.dlqAlertThreshold) || 0,
      mixedWorkload: Boolean(parsed.mixedWorkload),
      idempotentHandler: Boolean(parsed.idempotentHandler),
      payloadLimitKb: Number(parsed.payloadLimitKb) || 128
    };
  }

  static audit(cfg: QueueConfig): QueueAuditReport {
    const findings: QueueFinding[] = [];

    // QS-001: Missing Dead-Letter Queue
    if (!cfg.dlqEnabled) {
      findings.push({
        id: 'qs-001',
        ruleId: 'QS-001',
        severity: 'critical',
        title: 'Missing Dead-Letter Queue (DLQ)',
        description: 'Exhausted or poison-pill jobs have no quarantine queue and will loop or drop silently.',
        remediation: 'Enable a dedicated DLQ with maxReceiveCount/maxAttempts <= 5 and redrive inspection.'
      });
    }

    // QS-002: Visibility Timeout < 1.5x p99 Processing Time
    if (cfg.visibilityTimeoutMs < cfg.p99ProcessingMs * 1.5) {
      findings.push({
        id: 'qs-002',
        ruleId: 'QS-002',
        severity: 'critical',
        title: 'Visibility Timeout Shorter Than p99 Processing Time',
        description: `visibilityTimeoutMs (${cfg.visibilityTimeoutMs}ms) is below 1.5x p99ProcessingMs (${cfg.p99ProcessingMs}ms), triggering premature redelivery.`,
        remediation: `Raise visibilityTimeoutMs to at least ${Math.ceil(cfg.p99ProcessingMs * 2)}ms or add worker lease heartbeats.`
      });
    }

    // QS-003: Non-Idempotent Handler
    if (!cfg.idempotentHandler) {
      findings.push({
        id: 'qs-003',
        ruleId: 'QS-003',
        severity: 'critical',
        title: 'Non-Idempotent Job Handler Under At-Least-Once Delivery',
        description: 'Queue retries or visibility expirations will execute side effects multiple times.',
        remediation: 'Deduplicate via Idempotency-Key / unique jobId lock before mutating external state.'
      });
    }

    // QS-004: Unbounded or Excessive Retry Attempts
    if (cfg.maxAttempts <= 0 || cfg.maxAttempts > 8) {
      findings.push({
        id: 'qs-004',
        ruleId: 'QS-004',
        severity: 'high',
        title: `Excessive Retry Ceiling (maxAttempts=${cfg.maxAttempts})`,
        description: 'High retry counts keep poison-pill jobs cycling in active memory for hours.',
        remediation: 'Cap maxAttempts between 3 and 5 before routing to DLQ.'
      });
    }

    // QS-005: Fixed-Delay Retries
    if (cfg.backoffType === 'fixed') {
      findings.push({
        id: 'qs-005',
        ruleId: 'QS-005',
        severity: 'high',
        title: 'Fixed-Delay Retry Causes Synchronized Storms',
        description: 'Retrying failed jobs at a constant interval hammers struggling downstream services.',
        remediation: 'Switch backoffType to "exponential" with a base delay >= 1000ms.'
      });
    }

    // QS-006: Missing Jitter
    if (!cfg.jitterEnabled) {
      findings.push({
        id: 'qs-006',
        ruleId: 'QS-006',
        severity: 'high',
        title: 'Missing Full/Equal Jitter on Retries',
        description: 'Without jitter, batches of failed jobs wake up at identical timestamps (thundering herd).',
        remediation: 'Enable jitterEnabled: true to randomize retry wakeups across the backoff window.'
      });
    }

    // QS-007: Mixed Workload Starvation
    if (cfg.mixedWorkload) {
      findings.push({
        id: 'qs-007',
        ruleId: 'QS-007',
        severity: 'high',
        title: 'Monolithic Mixed Workload (Worker Starvation Risk)',
        description: 'Slow batch/PDF/AI jobs share worker slots with latency-sensitive webhooks or emails.',
        remediation: 'Split into isolated queues (e.g., critical-realtime vs background-batch).'
      });
    }

    // QS-008: Missing DLQ Alert Threshold
    if (cfg.dlqEnabled && cfg.dlqAlertThreshold <= 0) {
      findings.push({
        id: 'qs-008',
        ruleId: 'QS-008',
        severity: 'medium',
        title: 'Silent DLQ Without Alert Threshold',
        description: 'dlqAlertThreshold is unset (0), turning the DLQ into an unmonitored digital dumpster.',
        remediation: 'Set dlqAlertThreshold <= 10 and wire it to PagerDuty/Slack alerts.'
      });
    }

    // QS-009: Excessive Concurrency
    if (cfg.concurrency > 50) {
      findings.push({
        id: 'qs-009',
        ruleId: 'QS-009',
        severity: 'medium',
        title: `Excessive Worker Concurrency (${cfg.concurrency})`,
        description: 'High per-process concurrency risks Redis connection pool & Postgres socket exhaustion.',
        remediation: 'Keep per-worker concurrency between 5 and 25 and scale horizontally.'
      });
    }

    // QS-010: Oversized Payload Limit
    if (cfg.payloadLimitKb > 256) {
      findings.push({
        id: 'qs-010',
        ruleId: 'QS-010',
        severity: 'medium',
        title: `Oversized Queue Payload (${cfg.payloadLimitKb}KB)`,
        description: 'Large payloads exceed SQS 256KB limits and bloat Redis memory.',
        remediation: 'Use the Claim-Check pattern: store blobs in S3 and enqueue only the object key.'
      });
    }

    // QS-011: Aggressive Initial Backoff
    if (cfg.backoffDelayMs < 500) {
      findings.push({
        id: 'qs-011',
        ruleId: 'QS-011',
        severity: 'low',
        title: `Aggressive Initial Backoff (${cfg.backoffDelayMs}ms)`,
        description: 'Sub-500ms initial retry delay gives downstream dependencies zero recovery window.',
        remediation: 'Set backoffDelayMs to at least 1000ms.'
      });
    }

    // QS-012: Single Concurrency Bottleneck
    if (cfg.concurrency <= 1) {
      findings.push({
        id: 'qs-012',
        ruleId: 'QS-012',
        severity: 'low',
        title: 'Single-Worker Concurrency Bottleneck',
        description: 'concurrency=1 serializes independent jobs and causes head-of-line blocking.',
        remediation: 'Increase concurrency to 5–15 for I/O-bound workers.'
      });
    }

    let score = 100;
    for (const f of findings) {
      score -= SEVERITY_PENALTY[f.severity];
    }
    score = Math.max(0, Math.min(100, score));

    const duplicateRiskPct =
      cfg.visibilityTimeoutMs < cfg.p99ProcessingMs
        ? 42
        : cfg.visibilityTimeoutMs < cfg.p99ProcessingMs * 1.5
          ? 18
          : cfg.idempotentHandler
            ? 0
            : 4;

    const starvationRisk: QueueAuditReport['starvationRisk'] = cfg.mixedWorkload
      ? 'HIGH'
      : cfg.concurrency <= 2
        ? 'MEDIUM'
        : 'LOW';

    const hardened: QueueConfig = {
      name: cfg.name,
      provider: cfg.provider,
      concurrency: Math.min(20, Math.max(5, cfg.concurrency)),
      maxAttempts: 5,
      backoffType: 'exponential',
      backoffDelayMs: Math.max(1000, cfg.backoffDelayMs),
      jitterEnabled: true,
      visibilityTimeoutMs: Math.max(30000, Math.ceil(cfg.p99ProcessingMs * 2)),
      p99ProcessingMs: cfg.p99ProcessingMs,
      dlqEnabled: true,
      dlqAlertThreshold: 10,
      mixedWorkload: false,
      idempotentHandler: true,
      payloadLimitKb: Math.min(256, cfg.payloadLimitKb)
    };

    const generatedBullMqCode = `import { Queue, Worker } from 'bullmq';

export const ${cfg.name.replace(/[^a-zA-Z0-9]/g, '_')}Queue = new Queue('${cfg.name}', {
  defaultJobOptions: {
    attempts: ${hardened.maxAttempts},
    backoff: { type: '${hardened.backoffType}', delay: ${hardened.backoffDelayMs} },
    removeOnComplete: { count: 1000 },
    removeOnFail: false
  }
});

export const worker = new Worker('${cfg.name}', async (job) => {
  // Guarded by idempotency key: job.id
  return { processed: true, jobId: job.id };
}, {
  concurrency: ${hardened.concurrency},
  lockDuration: ${hardened.visibilityTimeoutMs}
});`;

    return {
      queueName: cfg.name,
      provider: cfg.provider,
      healthScore: score,
      grade: computeGrade(score),
      duplicateRiskPct,
      starvationRisk,
      findings,
      baselineConfigJson: JSON.stringify(cfg, null, 2),
      hardenedConfigJson: JSON.stringify(hardened, null, 2),
      generatedBullMqCode
    };
  }

  static toMarkdown(report: QueueAuditReport): string {
    const lines = [
      `# QueueSmith Audit Report — \`${report.queueName}\` (${report.provider.toUpperCase()})`,
      '',
      `- **Health Score:** ${report.healthScore}/100 (**Grade ${report.grade}**)`,
      `- **Duplicate Execution Risk:** ${report.duplicateRiskPct}%`,
      `- **Worker Starvation Risk:** ${report.starvationRisk}`,
      '',
      `## Findings (${report.findings.length})`,
      ''
    ];
    if (report.findings.length === 0) {
      lines.push('No reliability or starvation hazards detected. Queue passes all 12 QueueSmith checks.');
    } else {
      for (const f of report.findings) {
        lines.push(`### [${f.severity.toUpperCase()}] ${f.ruleId}: ${f.title}`);
        lines.push(`${f.description}`);
        lines.push(`- **Remediation:** ${f.remediation}`);
        lines.push('');
      }
    }
    return lines.join('\n');
  }
}

/**
 * QueueSmith Core Domain Types
 * Author: Jatin Sharma (https://jatinsh.netlify.app/)
 */

export type QueueProvider = 'bullmq' | 'sqs' | 'rabbitmq';

export type BackoffType = 'fixed' | 'exponential';

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export interface QueueConfig {
  name: string;
  provider: QueueProvider;
  concurrency: number;
  maxAttempts: number;
  backoffType: BackoffType;
  backoffDelayMs: number;
  jitterEnabled: boolean;
  visibilityTimeoutMs: number;
  p99ProcessingMs: number;
  dlqEnabled: boolean;
  dlqAlertThreshold: number;
  mixedWorkload: boolean;
  idempotentHandler: boolean;
  payloadLimitKb: number;
}

export interface QueueFinding {
  id: string;
  ruleId: string;
  severity: Severity;
  title: string;
  description: string;
  remediation: string;
}

export interface QueueAuditReport {
  queueName: string;
  provider: QueueProvider;
  healthScore: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'F';
  duplicateRiskPct: number;
  starvationRisk: 'HIGH' | 'MEDIUM' | 'LOW';
  findings: QueueFinding[];
  baselineConfigJson: string;
  hardenedConfigJson: string;
  generatedBullMqCode: string;
}

export type QueueSimScenario = 'poison-pill-storm' | 'visibility-mismatch' | 'hardened-dlq-isolation';

export interface QueueSimTick {
  tick: number;
  activeWorkers: number;
  dlqCount: number;
  duplicateExecutions: number;
  queuedRemaining: number;
  event: string;
}

export interface QueueSimResult {
  scenario: QueueSimScenario;
  jobsSubmitted: number;
  completed: number;
  dlqQuarantined: number;
  duplicateExecutions: number;
  p95WaitMs: number;
  workerUtilizationPct: number;
  timeline: QueueSimTick[];
}

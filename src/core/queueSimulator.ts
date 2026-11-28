/**
 * Deterministic Poison-Pill, Visibility Timeout & DLQ Isolation Simulator
 * Author: Jatin Sharma (https://jatinsh.netlify.app/)
 */

import { QueueSimResult, QueueSimScenario, QueueSimTick } from '../types.js';

export class QueueSimulator {
  static simulate(scenario: QueueSimScenario, jobsSubmitted = 120): QueueSimResult {
    const timeline: QueueSimTick[] = [];
    let completed = 0;
    let dlqQuarantined = 0;
    let duplicateExecutions = 0;
    let remaining = jobsSubmitted;

    if (scenario === 'poison-pill-storm') {
      for (let t = 1; t <= 10; t++) {
        const processed = t <= 3 ? 12 : 4;
        completed += processed;
        remaining = Math.max(0, remaining - processed);
        const dup = t >= 4 ? 3 : 0;
        duplicateExecutions += dup;
        timeline.push({
          tick: t,
          activeWorkers: 10,
          dlqCount: 0,
          duplicateExecutions,
          queuedRemaining: remaining,
          event:
            t >= 4
              ? 'Poison-pill jobs recycling endlessly (no DLQ) — worker starvation!'
              : 'Normal batch + 6 poison pills injected'
        });
      }
      return {
        scenario,
        jobsSubmitted,
        completed,
        dlqQuarantined: 0,
        duplicateExecutions,
        p95WaitMs: 9400,
        workerUtilizationPct: 100,
        timeline
      };
    }

    if (scenario === 'visibility-mismatch') {
      for (let t = 1; t <= 10; t++) {
        const processed = 11;
        completed += processed;
        remaining = Math.max(0, remaining - processed);
        const dup = t >= 2 ? 4 : 0;
        duplicateExecutions += dup;
        timeline.push({
          tick: t,
          activeWorkers: 10,
          dlqCount: t >= 7 ? 2 : 0,
          duplicateExecutions,
          queuedRemaining: remaining,
          event:
            t >= 2
              ? 'Visibility timeout (5s) expired before p99 job (8.5s) finished — duplicate run!'
              : 'Initial wave picked up'
        });
      }
      return {
        scenario,
        jobsSubmitted,
        completed,
        dlqQuarantined: 2,
        duplicateExecutions,
        p95WaitMs: 5200,
        workerUtilizationPct: 92,
        timeline
      };
    }

    // hardened-dlq-isolation
    for (let t = 1; t <= 8; t++) {
      const processed = Math.min(remaining, 18);
      completed += processed;
      remaining = Math.max(0, remaining - processed);
      if (t === 3) dlqQuarantined = 6;
      timeline.push({
        tick: t,
        activeWorkers: remaining > 0 ? 12 : 0,
        dlqCount: dlqQuarantined,
        duplicateExecutions: 0,
        queuedRemaining: remaining,
        event:
          t === 3
            ? '6 poison-pill jobs quarantined into DLQ after 3 jittered retries'
            : remaining === 0
              ? 'Queue drained cleanly with zero duplicates'
              : 'Isolated queue processing smoothly with lease heartbeats'
      });
    }

    return {
      scenario,
      jobsSubmitted,
      completed: jobsSubmitted - dlqQuarantined,
      dlqQuarantined,
      duplicateExecutions: 0,
      p95WaitMs: 640,
      workerUtilizationPct: 68,
      timeline
    };
  }
}

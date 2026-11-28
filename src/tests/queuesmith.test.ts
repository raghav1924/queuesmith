import test from 'node:test';
import assert from 'node:assert';
import { QueueAuditor } from '../core/queueAuditor.js';
import { QueueSimulator } from '../core/queueSimulator.js';
import { StudioServer } from '../studio/server.js';

test('QueueAuditor: detects missing DLQ, visibility mismatch, and starvation hazards', () => {
  const [monolith, sqs, hardened] = QueueAuditor.getBuiltInConfigs();

  const r1 = QueueAuditor.audit(monolith);
  assert.ok(r1.findings.some((f) => f.ruleId === 'QS-001'));
  assert.ok(r1.findings.some((f) => f.ruleId === 'QS-002'));
  assert.ok(r1.findings.some((f) => f.ruleId === 'QS-007'));
  assert.strictEqual(r1.starvationRisk, 'HIGH');
  assert.strictEqual(r1.grade, 'F');

  const r2 = QueueAuditor.audit(sqs);
  assert.ok(r2.findings.some((f) => f.ruleId === 'QS-002'));
  assert.ok(r2.duplicateRiskPct > 10);

  const r3 = QueueAuditor.audit(hardened);
  assert.strictEqual(r3.grade, 'A+');
  assert.strictEqual(r3.findings.length, 0);
  assert.ok(r3.generatedBullMqCode.includes('lockDuration'));

  const md = QueueAuditor.toMarkdown(r1);
  assert.ok(md.includes('QueueSmith Audit Report'));
});

test('QueueSimulator: hardened-dlq-isolation quarantines poison pills with zero duplicates', () => {
  const storm = QueueSimulator.simulate('poison-pill-storm', 120);
  const mismatch = QueueSimulator.simulate('visibility-mismatch', 120);
  const hardened = QueueSimulator.simulate('hardened-dlq-isolation', 120);

  assert.ok(storm.duplicateExecutions > 0);
  assert.ok(mismatch.duplicateExecutions > 0);
  assert.strictEqual(hardened.duplicateExecutions, 0);
  assert.strictEqual(hardened.dlqQuarantined, 6);
});

test('StudioServer: serves Bento Grid UI and REST audit/simulate endpoints', async () => {
  const studio = new StudioServer(7575);
  await studio.start();
  try {
    const health = await fetch('http://localhost:7575/api/health');
    assert.strictEqual(health.status, 200);

    const html = await fetch('http://localhost:7575/');
    const body = await html.text();
    assert.ok(body.includes('QueueSmith'));

    const simRes = await fetch('http://localhost:7575/api/simulate', {
      method: 'POST',
      body: JSON.stringify({ scenario: 'hardened-dlq-isolation', jobs: 120 })
    });
    const sim = (await simRes.json()) as { duplicateExecutions: number; dlqQuarantined: number };
    assert.strictEqual(sim.duplicateExecutions, 0);
    assert.strictEqual(sim.dlqQuarantined, 6);
  } finally {
    await studio.stop();
  }
});

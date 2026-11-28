#!/usr/bin/env node
/**
 * QueueSmith CLI
 * Author: Jatin Sharma (https://jatinsh.netlify.app/)
 */

import fs from 'fs';
import { QueueAuditor } from './core/queueAuditor.js';
import { QueueSimulator } from './core/queueSimulator.js';
import { StudioServer } from './studio/server.js';
import { QueueSimScenario } from './types.js';

const VERSION = '1.0.0';

function printHelp() {
  console.log(`
QueueSmith v${VERSION} — Background Job Queue Linter, DLQ & Poison-Pill Simulator

USAGE:
  queuesmith <command> [options]

COMMANDS:
  studio [--port 7474]                 Launch Embedded Bento Grid Studio
  audit <config.json|preset-name>      Audit a queue config (--json, --md, --fail-under N)
  simulate <scenario>                  Simulate poison-pill-storm | visibility-mismatch | hardened-dlq-isolation
  presets                              List built-in queue config fixtures
  version                              Print version
  help                                 Show help
`);
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'help';

  switch (cmd) {
    case 'presets': {
      console.log('\nBuilt-in QueueSmith Presets:');
      for (const p of QueueAuditor.getBuiltInConfigs()) {
        console.log(`  - ${p.name.padEnd(28)} [${p.provider.toUpperCase()}]`);
      }
      console.log('');
      break;
    }
    case 'audit': {
      const target = args[1] || 'monolith-events-queue';
      const preset = QueueAuditor.getBuiltInConfigs().find((c) => c.name === target);
      const cfg = preset
        ? preset
        : QueueAuditor.parseConfig(fs.readFileSync(target, 'utf8'));
      const report = QueueAuditor.audit(cfg);

      if (args.includes('--json')) {
        console.log(JSON.stringify(report, null, 2));
      } else if (args.includes('--md')) {
        console.log(QueueAuditor.toMarkdown(report));
      } else {
        console.log(
          `\nQueueSmith Audit: ${report.queueName} [${report.provider.toUpperCase()}] -> ${report.healthScore}/100 [Grade ${report.grade}]`
        );
        console.log(
          `Duplicate Risk: ${report.duplicateRiskPct}% | Starvation Risk: ${report.starvationRisk}\n`
        );
        for (const f of report.findings) {
          console.log(`  [${f.severity.toUpperCase()}] ${f.ruleId}: ${f.title}`);
        }
        console.log('');
      }

      const failIdx = args.indexOf('--fail-under');
      if (failIdx !== -1 && args[failIdx + 1]) {
        const threshold = Number(args[failIdx + 1]);
        if (report.healthScore < threshold) {
          process.exit(1);
        }
      }
      break;
    }
    case 'simulate': {
      const scenario = (args[1] as QueueSimScenario) || 'hardened-dlq-isolation';
      console.log(JSON.stringify(QueueSimulator.simulate(scenario), null, 2));
      break;
    }
    case 'studio': {
      const pIdx = args.indexOf('--port');
      const port = pIdx !== -1 && args[pIdx + 1] ? parseInt(args[pIdx + 1], 10) : 7474;
      const studio = new StudioServer(port);
      await studio.start();
      console.log(`QueueSmith Bento Grid Studio live at http://localhost:${port}`);
      break;
    }
    case 'version':
    case '-v':
    case '--version':
      console.log(`v${VERSION}`);
      break;
    default:
      printHelp();
      break;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

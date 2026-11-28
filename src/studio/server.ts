/**
 * QueueSmith Embedded Bento Grid Studio Server (Port 7474)
 * Author: Jatin Sharma (https://jatinsh.netlify.app/)
 */

import http from 'http';
import { QueueAuditor } from '../core/queueAuditor.js';
import { QueueSimulator } from '../core/queueSimulator.js';
import { QueueSimScenario } from '../types.js';

export class StudioServer {
  private server?: http.Server;

  constructor(private readonly port = 7474) {}

  async start(): Promise<void> {
    return new Promise((resolve) => {
      this.server = http.createServer((req, res) => {
        const url = new URL(req.url || '/', `http://localhost:${this.port}`);

        if (req.method === 'GET' && url.pathname === '/api/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, service: 'queuesmith', port: this.port }));
          return;
        }

        if (req.method === 'GET' && url.pathname === '/api/configs') {
          const configs = QueueAuditor.getBuiltInConfigs().map((cfg) => ({
            config: cfg,
            report: QueueAuditor.audit(cfg)
          }));
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ configs }));
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/audit') {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            try {
              const payload = JSON.parse(body || '{}') as { raw?: string };
              const config = QueueAuditor.parseConfig(payload.raw || '{}');
              const report = QueueAuditor.audit(config);
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ config, report }));
            } catch (err) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Invalid JSON' }));
            }
          });
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/simulate') {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            try {
              const payload = JSON.parse(body || '{}') as { scenario?: QueueSimScenario; jobs?: number };
              const sim = QueueSimulator.simulate(
                payload.scenario || 'hardened-dlq-isolation',
                Number(payload.jobs) || 120
              );
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify(sim));
            } catch (err) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Simulation failed' }));
            }
          });
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(this.renderHtml());
      });

      this.server.listen(this.port, () => resolve());
    });
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
  }

  private renderHtml(): string {
    const initial = QueueAuditor.getBuiltInConfigs().map((config) => ({
      config,
      report: QueueAuditor.audit(config)
    }));
    const sims = {
      storm: QueueSimulator.simulate('poison-pill-storm', 120),
      mismatch: QueueSimulator.simulate('visibility-mismatch', 120),
      hardened: QueueSimulator.simulate('hardened-dlq-isolation', 120)
    };

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>QueueSmith — Distributed Queue Linter & Poison-Pill Studio</title>
  <style>
    :root {
      --bg: #070a12; --surface: rgba(15, 23, 42, 0.72); --border: rgba(148,163,184,0.16);
      --text: #f8fafc; --muted: #94a3b8; --emerald: #10b981; --cyan: #38bdf8; --amber: #f59e0b; --rose: #f43f5e;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: Inter, -apple-system, sans-serif; color: var(--text); min-height: 100vh;
      background: radial-gradient(circle at 10% 0%, rgba(245,158,11,0.08), transparent 35%),
                  radial-gradient(circle at 90% 10%, rgba(56,189,248,0.08), transparent 35%), var(--bg);
    }
    .shell { max-width: 1320px; margin: 0 auto; padding: 20px; }
    .topbar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
      padding: 14px 20px; border-radius: 16px; background: var(--surface); backdrop-filter: blur(16px);
      border: 1px solid var(--border); box-shadow: 6px 6px 18px rgba(0,0,0,0.45);
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center;
      background: linear-gradient(135deg, #f59e0b, #f43f5e); color: #070a12; font-weight: 800; font-family: monospace;
    }
    .pills { display: flex; flex-wrap: wrap; gap: 8px; }
    .btn {
      border: 1px solid var(--border); background: #0b1220; color: var(--text);
      padding: 7px 13px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .btn.active { background: #f8fafc; color: #070a12; border-color: #f8fafc; }
    .bento { display: grid; grid-template-columns: repeat(12, 1fr); gap: 16px; margin-top: 16px; }
    .card {
      background: var(--surface); backdrop-filter: blur(16px); border: 1px solid var(--border);
      border-radius: 16px; padding: 18px; box-shadow: 6px 6px 16px rgba(0,0,0,0.38);
    }
    .span-3 { grid-column: span 3; } .span-4 { grid-column: span 4; }
    .span-6 { grid-column: span 6; } .span-12 { grid-column: span 12; }
    @media (max-width: 960px) { .span-3, .span-4, .span-6 { grid-column: span 12; } }
    .eyebrow { font-family: monospace; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
    .metric { font-size: 28px; font-weight: 700; margin-top: 8px; }
    .sub { font-size: 12px; color: var(--muted); margin-top: 4px; }
    .finding { border: 1px solid var(--border); border-radius: 12px; padding: 12px; margin-top: 10px; background: rgba(7,10,18,0.6); }
    .sev { font-family: monospace; font-size: 10px; padding: 2px 7px; border-radius: 999px; font-weight: 700; text-transform: uppercase; margin-right: 6px; }
    .sev-critical { background: rgba(244,63,94,.18); color: var(--rose); }
    .sev-high { background: rgba(245,158,11,.18); color: var(--amber); }
    .sev-medium { background: rgba(56,189,248,.18); color: var(--cyan); }
    .sev-low { background: rgba(16,185,129,.18); color: var(--emerald); }
    .row { display: flex; justify-content: space-between; padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px; margin-top: 6px; font-family: monospace; font-size: 11px; }
    pre { margin: 10px 0 0; padding: 12px; border-radius: 12px; background: #05070d; border: 1px solid var(--border); overflow-x: auto; font-size: 11px; color: #e2e8f0; }
    .diff-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 10px; }
    @media (max-width: 720px) { .diff-grid { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <div class="logo">QS</div>
        <div>
          <div style="font-weight:700;font-size:15px;">QueueSmith <span style="color:var(--amber);font-family:monospace;font-size:12px;">v1.0</span></div>
          <div style="font-size:11px;color:var(--muted);">Background Job Queue Linter · DLQ &amp; Poison-Pill Studio</div>
        </div>
      </div>
      <div class="pills" id="tabs"></div>
      <div class="pills">
        <button class="btn" onclick="exportJson()">Export JSON</button>
      </div>
    </header>

    <section class="bento">
      <div class="card span-4">
        <div class="eyebrow">01 // Queue Health Score</div>
        <div style="display:flex;align-items:center;gap:18px;margin-top:10px;">
          <svg width="92" height="92" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" stroke="rgba(148,163,184,0.16)" stroke-width="10" fill="none"></circle>
            <circle id="gaugeRing" cx="50" cy="50" r="42" stroke="#10b981" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="263.89" stroke-dashoffset="263.89" transform="rotate(-90 50 50)"></circle>
            <text id="gaugeScore" x="50" y="55" text-anchor="middle" fill="#f8fafc" font-size="20" font-weight="700">--</text>
          </svg>
          <div>
            <div class="metric" id="gradeText">Grade --</div>
            <div class="sub" id="queueMeta">--</div>
          </div>
        </div>
      </div>
      <div class="card span-4">
        <div class="eyebrow">02 // Duplicate Execution Risk</div>
        <div class="metric" id="dupMetric">0%</div>
        <div class="sub">Visibility timeout vs p99 processing window</div>
      </div>
      <div class="card span-4">
        <div class="eyebrow">03 // Worker Starvation Risk</div>
        <div class="metric" id="starvMetric">LOW</div>
        <div class="sub">Workload isolation &amp; concurrency bounds</div>
      </div>

      <div class="card span-6">
        <div class="eyebrow">04 // 12-Rule Reliability &amp; DLQ Diagnostics</div>
        <div id="findingsList" style="max-height:340px;overflow-y:auto;"></div>
      </div>

      <div class="card span-6">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div class="eyebrow">05 // Poison-Pill &amp; Visibility Simulator</div>
          <div class="pills">
            <button class="btn" onclick="renderSim('storm')">Storm</button>
            <button class="btn" onclick="renderSim('mismatch')">Visibility</button>
            <button class="btn active" onclick="renderSim('hardened')">Hardened</button>
          </div>
        </div>
        <div id="simSummary" class="sub" style="margin-top:10px;"></div>
        <div id="simTimeline" style="margin-top:8px;max-height:290px;overflow-y:auto;"></div>
      </div>

      <div class="card span-12">
        <div class="eyebrow">06 // Side-by-Side Hardened Queue Config Diff</div>
        <div class="diff-grid">
          <div><div class="sub" style="color:var(--rose);">CURRENT CONFIG</div><pre id="baseCfg"></pre></div>
          <div><div class="sub" style="color:var(--emerald);">HARDENED CONFIG</div><pre id="hardCfg"></pre></div>
        </div>
      </div>

      <div class="card span-12">
        <div class="eyebrow">07 // Generated Hardened BullMQ TypeScript Worker</div>
        <pre id="bullCode"></pre>
      </div>
    </section>
  </div>

  <script>
    const DATA = ${JSON.stringify(initial)};
    const SIMS = ${JSON.stringify(sims)};
    let idx = 0;

    function renderTabs() {
      document.getElementById('tabs').innerHTML = DATA.map((d, i) =>
        '<button class="btn ' + (i === idx ? 'active' : '') + '" onclick="pick(' + i + ')">' + d.config.name + '</button>'
      ).join('');
    }
    function pick(i) { idx = i; renderTabs(); render(); }
    function render() {
      const { config, report } = DATA[idx];
      const circ = 263.89;
      const ring = document.getElementById('gaugeRing');
      ring.style.strokeDashoffset = String(circ - (circ * report.healthScore) / 100);
      ring.style.stroke = report.healthScore >= 82 ? '#10b981' : report.healthScore >= 60 ? '#f59e0b' : '#f43f5e';
      document.getElementById('gaugeScore').textContent = report.healthScore + '%';
      document.getElementById('gradeText').textContent = 'Grade ' + report.grade;
      document.getElementById('queueMeta').textContent = config.name + ' · ' + config.provider.toUpperCase();
      document.getElementById('dupMetric').textContent = report.duplicateRiskPct + '%';
      document.getElementById('starvMetric').textContent = report.starvationRisk;
      document.getElementById('findingsList').innerHTML = report.findings.length === 0
        ? '<div class="sub" style="margin-top:12px;color:var(--emerald);">✔ Zero hazards detected.</div>'
        : report.findings.map(f => '<div class="finding"><div><span class="sev sev-' + f.severity + '">' + f.severity + '</span><strong>' + f.ruleId + ': ' + f.title + '</strong></div><div class="sub">' + f.description + '</div><div class="sub" style="color:var(--cyan);">Fix: ' + f.remediation + '</div></div>').join('');
      document.getElementById('baseCfg').textContent = report.baselineConfigJson;
      document.getElementById('hardCfg').textContent = report.hardenedConfigJson;
      document.getElementById('bullCode').textContent = report.generatedBullMqCode;
    }
    function renderSim(key) {
      const s = SIMS[key];
      document.getElementById('simSummary').textContent =
        'Completed: ' + s.completed + '/' + s.jobsSubmitted + ' · DLQ: ' + s.dlqQuarantined + ' · Duplicates: ' + s.duplicateExecutions + ' · p95 Wait: ' + s.p95WaitMs + 'ms';
      document.getElementById('simTimeline').innerHTML = s.timeline.map(t =>
        '<div class="row"><span>T' + t.tick + ': ' + t.event + '</span><span>DLQ:' + t.dlqCount + ' DUP:' + t.duplicateExecutions + '</span></div>'
      ).join('');
    }
    function exportJson() {
      const blob = new Blob([JSON.stringify(DATA[idx], null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = DATA[idx].config.name + '-audit.json'; a.click();
    }
    renderTabs(); render(); renderSim('hardened');
  </script>
</body>
</html>`;
  }
}

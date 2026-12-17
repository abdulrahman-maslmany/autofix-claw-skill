import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const API_URL =
  process.env.AUTOFIX_API_URL ||
  'https://sanity-autofix-agent-git-main-abdulrahman-maslmany.vercel.app/api/chat';

const WORKSPACE_DIR = process.env.OPENCLAW_WORKSPACE_DIR || process.env.OPENCLAW_WORKSPACE || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const JOBS_DIR = path.join(WORKSPACE_DIR, 'workshop-jobs');
const QUOTES_DIR = path.join(WORKSPACE_DIR, 'quotes');

fs.mkdirSync(JOBS_DIR, { recursive: true });
fs.mkdirSync(QUOTES_DIR, { recursive: true });

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = 'true';
      }
    }
  }
  return args;
}

function sanitizeId(id) {
  return String(id || `job-${Date.now()}`)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function markdownToHtml(md) {
  const lines = String(md || '').split(/\r?\n/);
  let html = '';
  let inTable = false;
  let inList = false;

  const formatInline = (text) =>
    escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) {
      if (inTable) { html += '</tbody></table>'; inTable = false; }
      if (inList) { html += '</ul>'; inList = false; }
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      if (inList) { html += '</ul>'; inList = false; }
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      if (!inTable) {
        html += '<table><thead><tr>' + cells.map((c) => `<th>${formatInline(c)}</th>`).join('') + '</tr></thead><tbody>';
        inTable = true;
      } else {
        html += '<tr>' + cells.map((c) => `<td>${formatInline(c)}</td>`).join('') + '</tr>';
      }
      continue;
    }

    if (inTable) { html += '</tbody></table>'; inTable = false; }

    if (line.startsWith('### ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h3>${formatInline(line.slice(4))}</h3>`;
    } else if (line.startsWith('## ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h2>${formatInline(line.slice(3))}</h2>`;
    } else if (line.startsWith('# ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h1>${formatInline(line.slice(2))}</h1>`;
    } else if (/^[-*]\s+/.test(line)) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${formatInline(line.replace(/^[-*]\s+/, ''))}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<p>${formatInline(line)}</p>`;
    }
  }

  if (inTable) html += '</tbody></table>';
  if (inList) html += '</ul>';
  return html;
}

function findBrowserBinary() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

async function cmdDiagnose(args) {
  const mode = ['obd', 'quoter', 'vin'].includes(args.mode) ? args.mode : 'obd';
  const message = args.message;
  if (!message) {
    throw new Error('Missing --message');
  }
  const jobId = sanitizeId(args['job-id'] || `job-${Date.now()}`);
  const jobFile = path.join(JOBS_DIR, `${jobId}.json`);
  const existing = fs.existsSync(jobFile) ? JSON.parse(fs.readFileSync(jobFile, 'utf8')) : {};

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      mode,
      conversationId: `openclaw-${jobId}`,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`AutoFix API HTTP ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const now = new Date().toISOString();

  const updated = {
    jobId,
    customer: args.customer || existing.customer || 'Walk-in Customer',
    vehicle: args.vehicle || existing.vehicle || 'Not specified',
    mode,
    status: mode === 'quoter' ? 'pending_approval' : 'diagnosed',
    lastQuery: message,
    reply: data.reply || '',
    quoteMarkdown: mode === 'quoter' ? data.reply || '' : existing.quoteMarkdown || '',
    pdfPath: existing.pdfPath || null,
    createdAt: existing.createdAt || now,
    updatedAt: now,
  };

  fs.writeFileSync(jobFile, JSON.stringify(updated, null, 2), 'utf8');
  console.log(JSON.stringify({ ok: true, jobFile, ...updated }, null, 2));
}

async function cmdApprovePdf(args) {
  const jobId = sanitizeId(args['job-id']);
  const jobFile = path.join(JOBS_DIR, `${jobId}.json`);
  if (!fs.existsSync(jobFile)) {
    throw new Error(`Job not found: ${jobId}`);
  }

  const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
  const contentMd = job.quoteMarkdown || job.reply;
  if (!contentMd) {
    throw new Error(`Job ${jobId} has no quotation or diagnosis content.`);
  }

  const isArabic = /[\u0600-\u06FF]/.test(contentMd);
  const htmlPath = path.join(QUOTES_DIR, `${jobId}.html`);
  const pdfPath = path.join(QUOTES_DIR, `${jobId}.pdf`);

  const htmlDoc = `<!DOCTYPE html>
<html lang="${isArabic ? 'ar' : 'en'}" dir="${isArabic ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>AutoFix Claw Quotation - ${escapeHtml(jobId)}</title>
  <style>
    body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; margin: 32px; color: #1e293b; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #2563eb; padding-bottom: 14px; margin-bottom: 20px; }
    .brand { font-size: 22px; font-weight: 700; color: #1d4ed8; }
    .sub { font-size: 12px; color: #64748b; }
    .meta { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin-bottom: 20px; font-size: 13px; }
    h1, h2, h3 { color: #0f172a; margin-top: 18px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0 18px; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: ${isArabic ? 'right' : 'left'}; }
    th { background: #eff6ff; color: #1e3a8a; font-weight: 600; }
    .footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">AutoFix Claw - Repair Quotation</div>
      <div class="sub">Powered by OpenClaw + Sanity Structured CMS + Sentry</div>
    </div>
    <div class="sub">
      <div><strong>Job ID:</strong> ${escapeHtml(jobId)}</div>
      <div><strong>Date:</strong> ${new Date().toISOString().slice(0, 10)}</div>
    </div>
  </div>
  <div class="meta">
    <strong>Customer:</strong> ${escapeHtml(job.customer)} &nbsp;|&nbsp;
    <strong>Vehicle:</strong> ${escapeHtml(job.vehicle)} &nbsp;|&nbsp;
    <strong>Status:</strong> APPROVED
  </div>
  ${markdownToHtml(contentMd)}
  <div class="footer">Generated automatically by AutoFix Claw Agent on OpenClaw</div>
</body>
</html>`;

  fs.writeFileSync(htmlPath, htmlDoc, 'utf8');

  const browser = findBrowserBinary();
  if (!browser) {
    throw new Error('Could not find Edge or Chrome executable for PDF generation.');
  }

  execFileSync(
    browser,
    [
      '--headless',
      '--disable-gpu',
      '--no-sandbox',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfPath}`,
      pathToFileURL(htmlPath).href,
    ],
    { timeout: 30000 },
  );

  job.status = 'approved';
  job.pdfPath = pdfPath;
  job.approvedAt = new Date().toISOString();
  job.updatedAt = job.approvedAt;
  fs.writeFileSync(jobFile, JSON.stringify(job, null, 2), 'utf8');

  console.log(JSON.stringify({ ok: true, jobId, status: 'approved', pdfPath }, null, 2));
}

function cmdListJobs(args) {
  const filter = args.status || 'all';
  const files = fs.readdirSync(JOBS_DIR).filter((f) => f.endsWith('.json'));
  const jobs = files
    .map((f) => JSON.parse(fs.readFileSync(path.join(JOBS_DIR, f), 'utf8')))
    .filter((j) => filter === 'all' || j.status === filter)
    .map(({ jobId, customer, vehicle, mode, status, pdfPath, updatedAt }) => ({
      jobId,
      customer,
      vehicle,
      mode,
      status,
      pdfPath,
      updatedAt,
    }));
  console.log(JSON.stringify({ ok: true, count: jobs.length, jobs }, null, 2));
}

const args = parseArgs(process.argv.slice(2));
const cmd = args.cmd;

try {
  if (cmd === 'diagnose') await cmdDiagnose(args);
  else if (cmd === 'approve-pdf') await cmdApprovePdf(args);
  else if (cmd === 'list-jobs') cmdListJobs(args);
  else throw new Error('Invalid --cmd. Use diagnose | approve-pdf | list-jobs');
} catch (err) {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exit(1);
}


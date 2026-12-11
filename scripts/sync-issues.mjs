#!/usr/bin/env node
/**
 * Sinkronisasi dua arah TASK.md <-> GitHub Issues (Zero Dependency — Node.js >= 18).
 * Tidak membutuhkan `bun` maupun `gh` CLI di mesin lokal.
 *
 * Cara pakai:
 *   Pratinjau lokal (tanpa koneksi GitHub):
 *     node scripts/sync-issues.mjs --dry-run
 *
 *   Sinkronkan ke GitHub (membuat label, membuat/memperbarui 57 issue, sinkron status,
 *   dan menulis balik nomor #Issue ke TASK.md):
 *     GITHUB_TOKEN=ghp_xxx node scripts/sync-issues.mjs --apply
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TASK_FILE = path.join(ROOT, 'TASK.md');

const args = new Set(process.argv.slice(2));
const applyMode = args.has('--apply');
const skipStretch = args.has('--no-stretch');

const LABEL_COLORS = {
  'epic:setup': '0F0B2C',
  'epic:core-backend': '303CEC',
  'epic:radar-evakuasi': 'F65A4B',
  'epic:lingkar-keluarga': '3C8558',
  'epic:rekomendasi': 'F2994A',
  'epic:simulasi-3d': '5319E7',
  'epic:compliance': '006B75',
  'epic:stretch': '6E6B85',
  'P0': 'B60205',
  'P1': 'D93F0B',
  'P2': 'FBCA04',
  'P3': 'C2E0C6',
  'in-progress': '1D76DB',
  'dev-a': 'BFD4F2',
  'dev-b': 'C5DEF5',
  'dev-c': 'D4C5F9',
  'dev-d': 'FEF2C0',
};

const MANAGED_LABELS = new Set(Object.keys(LABEL_COLORS));

function parseTasks(markdown) {
  const lines = markdown.split(/\r?\n/);
  const tasks = [];
  const headerRe = /^###\s+-\s+\[( |x|-)\]\s+([A-Z]+-\d+):\s+(.+?)\s*$/;
  const metaRe =
    /^-\s+\*\*Epic:\*\*\s+`([^`]+)`\s*\|\s*\*\*Owner:\*\*\s+`([^`]+)`\s*\|\s*\*\*Priority:\*\*\s+`([^`]+)`\s*\|\s*\*\*Issue:\*\*\s+(?:`(-)`|#(\d+))\s*\|\s*\*\*Branch:\*\*\s+`([^`]+)`\s*\|\s*\*\*Depends on:\*\*\s+`([^`]+)`/;

  let current = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const hMatch = line.match(headerRe);
    if (hMatch) {
      if (current) tasks.push(current);
      const rawMark = hMatch[1];
      current = {
        headerLineIndex: i,
        metaLineIndex: -1,
        status: rawMark === 'x' ? 'done' : rawMark === '-' ? 'in_progress' : 'todo',
        id: hMatch[2],
        title: hMatch[3],
        epic: '',
        owner: '',
        priority: '',
        issueNumber: null,
        branch: '',
        dependsOn: '-',
        detailLines: [],
      };
      continue;
    }

    if (!current) continue;

    if (line.startsWith('---') || line.startsWith('## ')) {
      tasks.push(current);
      current = null;
      continue;
    }

    if (current.metaLineIndex === -1) {
      const mMatch = line.match(metaRe);
      if (mMatch) {
        current.metaLineIndex = i;
        current.epic = mMatch[1];
        current.owner = mMatch[2];
        current.priority = mMatch[3];
        current.issueNumber = mMatch[5] ? Number(mMatch[5]) : null;
        current.branch = mMatch[6];
        current.dependsOn = mMatch[7];
        continue;
      }
    }

    current.detailLines.push(line);
  }
  if (current) tasks.push(current);

  for (const t of tasks) {
    if (t.metaLineIndex === -1) {
      throw new Error(`Baris metadata tidak ditemukan atau format salah pada task ${t.id} (baris ${t.headerLineIndex + 1})`);
    }
  }
  return { lines, tasks };
}

function buildIssueBody(task) {
  const mark = task.status === 'done' ? 'x' : ' ';
  const formattedDetails = task.detailLines
    .map((line) => {
      // Ubah sub-bullet (2 spasi) di Rincian Pekerjaan & Kriteria Selesai menjadi checkbox interaktif GitHub
      if (/^ {2}-\s+(?!\[[ x]\])/.test(line)) {
        return line.replace(/^ {2}-\s+/, `  - [${mark}] `);
      }
      return line;
    })
    .join('\n')
    .trim();

  return [
    `> Auto-generated & disinkronkan dari \`TASK.md\` (**${task.id}** — **VULKAS**).`,
    `> Wajib kerjakan di branch dari \`dev\` (\`${task.branch}\`), update status di \`TASK.md\`, dan buka PR kembali ke \`dev\` (bukan \`main\`).`,
    '',
    `| Task ID | Epic | Owner | Prioritas | Branch Fitur | Depends On |`,
    `| :--- | :--- | :--- | :--- | :--- | :--- |`,
    `| \`${task.id}\` | \`${task.epic}\` | \`${task.owner}\` | \`${task.priority}\` | \`${task.branch}\` | \`${task.dependsOn}\` |`,
    '',
    formattedDetails,
  ].join('\n');
}

function detectRepo() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY.trim();
  try {
    const remote = execSync('git remote get-url origin', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
    const m = remote.match(/github\.com[:/]([^/]+\/[^/.]+)(?:\.git)?$/i);
    if (m) return m[1];
  } catch {
    // Abaikan bila belum ada git remote
  }
  return null;
}

async function ghRequest(token, repo, method, endpoint, body) {
  const res = await fetch(`https://api.github.com/repos/${repo}${endpoint}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'vulkas-magma-hackathon-task-sync',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`GitHub API ${method} ${endpoint} gagal (HTTP ${res.status}): ${data.message || JSON.stringify(data)}`);
  }
  return data;
}

async function main() {
  const raw = fs.readFileSync(TASK_FILE, 'utf8');
  const { lines, tasks } = parseTasks(raw);
  const filtered = skipStretch ? tasks.filter((t) => t.epic !== 'epic:stretch') : tasks;

  console.log(`Terbaca ${filtered.length} task dari TASK.md:\n`);
  for (const t of filtered) {
    const issueTag = t.issueNumber ? `#${t.issueNumber}` : '(belum ada issue)';
    console.log(`  [${t.status.padEnd(11)}] ${t.id} (${t.priority} | ${t.epic.padEnd(21)}) ${issueTag} -> ${t.title}`);
  }

  if (!applyMode) {
    console.log('\nMode --dry-run selesai. Gunakan `--apply` dengan env `GITHUB_TOKEN` untuk menyinkronkan ke GitHub Issues.');
    return;
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error('Variabel lingkungan GITHUB_TOKEN wajib diisi saat menjalankan --apply.');
  }
  const repo = detectRepo();
  if (!repo) {
    throw new Error('Tidak dapat mendeteksi owner/repo dari `git remote get-url origin`. Isi env GITHUB_REPOSITORY=owner/repo.');
  }

  console.log(`\nMenyinkronkan ${filtered.length} task ke repositori GitHub: ${repo}...`);

  // 1. Pastikan seluruh label tersedia
  const existingLabels = await ghRequest(token, repo, 'GET', '/labels?per_page=100');
  const existingNames = new Set(existingLabels.map((l) => l.name));
  for (const [name, color] of Object.entries(LABEL_COLORS)) {
    if (!existingNames.has(name)) {
      await ghRequest(token, repo, 'POST', '/labels', { name, color });
      console.log(`  + Label dibuat: ${name}`);
    }
  }

  // 2. Muat semua issue yang sudah ada untuk mencegah duplikasi & menyinkronkan perubahan
  const allIssues = [];
  for (let page = 1; page <= 10; page++) {
    const batch = await ghRequest(token, repo, 'GET', `/issues?state=all&per_page=100&page=${page}`);
    const onlyIssues = batch.filter((it) => !it.pull_request);
    allIssues.push(...onlyIssues);
    if (batch.length < 100) break;
  }

  const issueByTaskId = new Map();
  const issueByNumber = new Map();
  for (const iss of allIssues) {
    issueByNumber.set(iss.number, iss);
    const m = iss.title.match(/^\[([A-Z]+-\d+)\]/);
    if (m && !issueByTaskId.has(m[1])) {
      issueByTaskId.set(m[1], iss);
    }
  }

  // Tutup issue format lama `[T-01]` yang digantikan ID baru (PREFIX-NN)
  for (const iss of allIssues) {
    if (/^\[T-\d+\]/.test(iss.title) && iss.state === 'open') {
      await ghRequest(token, repo, 'POST', `/issues/${iss.number}/comments`, {
        body: 'Digantikan oleh format ID baru (SETUP-/CORE-/RADAR-/CIRCLE-/PIC-/SIM-/FINAL-/PLUS-). Issue ini ditutup otomatis.',
      });
      await ghRequest(token, repo, 'PATCH', `/issues/${iss.number}`, { state: 'closed', labels: [] });
      console.log(`  - Issue format lama ditutup: #${iss.number} ${iss.title}`);
    }
  }

  let fileUpdated = false;

  for (const task of filtered) {
    const issueTitle = `[${task.id}] ${task.title}`;
    const issueBody = buildIssueBody(task);
    const managedForTask = [task.epic, task.priority, task.owner.toLowerCase(), ...(task.status === 'in_progress' ? ['in-progress'] : [])];
    const desiredState = task.status === 'done' ? 'closed' : 'open';

    // Prioritaskan kecocokan prefix [ID] agar perombakan urutan task tetap menyasar ID yang tepat
    let existing = issueByTaskId.get(task.id) || (task.issueNumber && issueByNumber.get(task.issueNumber)) || null;

    if (!existing) {
      const created = await ghRequest(token, repo, 'POST', '/issues', {
        title: issueTitle,
        body: issueBody,
        labels: managedForTask,
      });
      if (desiredState === 'closed') {
        await ghRequest(token, repo, 'PATCH', `/issues/${created.number}`, { state: 'closed' });
      }
      task.issueNumber = created.number;
      console.log(`  + Issue dibuat: #${created.number} -> ${issueTitle}`);
    } else {
      task.issueNumber = existing.number;
      const currentLabels = existing.labels.map((l) => (typeof l === 'string' ? l : l.name));
      // Pertahankan label custom tim (di luar MANAGED_LABELS), lalu ganti label epic/priority/in-progress sesuai TASK.md terbaru
      const customLabels = currentLabels.filter((l) => !MANAGED_LABELS.has(l));
      const nextLabels = [...new Set([...customLabels, ...managedForTask])];

      const sameLabels =
        currentLabels.length === nextLabels.length && nextLabels.every((l) => currentLabels.includes(l));
      const sameBody = (existing.body || '').trim() === issueBody.trim();
      const sameTitle = existing.title === issueTitle;
      const sameState = existing.state === desiredState;

      if (!sameLabels || !sameBody || !sameTitle || !sameState) {
        await ghRequest(token, repo, 'PATCH', `/issues/${existing.number}`, {
          title: issueTitle,
          body: issueBody,
          state: desiredState,
          labels: nextLabels,
        });
        console.log(`  ~ Issue diperbarui: #${existing.number} -> ${issueTitle} (${desiredState})`);
      }
    }

    const expectedMeta = `- **Epic:** \`${task.epic}\` | **Owner:** \`${task.owner}\` | **Priority:** \`${task.priority}\` | **Issue:** #${task.issueNumber} | **Branch:** \`${task.branch}\` | **Depends on:** \`${task.dependsOn}\``;
    if (lines[task.metaLineIndex] !== expectedMeta) {
      lines[task.metaLineIndex] = expectedMeta;
      fileUpdated = true;
    }
  }

  if (fileUpdated) {
    fs.writeFileSync(TASK_FILE, lines.join('\n'), 'utf8');
    console.log('\nTASK.md berhasil diperbarui dengan nomor #Issue terbaru.');
  } else {
    console.log('\nTASK.md sudah sinkron 100% dengan GitHub Issues.');
  }
}

main().catch((err) => {
  console.error('[sync-issues] ERROR:', err.message);
  process.exit(1);
});

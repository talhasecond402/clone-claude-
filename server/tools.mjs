import fs from 'fs/promises';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);
const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
const ALLOWED_ROOTS = IS_VERCEL ? [process.cwd(), '/tmp'] : ['/home/user', process.cwd(), '/tmp'];
const DEFAULT_BASE = IS_VERCEL ? process.cwd() : (process.env.DEFAULT_WORKSPACE || '/home/user/workspace');
const IGNORED_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '.next', '.vite', '__pycache__', '.cache', '.turbo',
]);

export function resolveSafePath(targetPath, baseDir = DEFAULT_BASE) {
  let target = targetPath;
  if (IS_VERCEL && typeof target === 'string' && target.startsWith('/home/user')) {
    target = process.cwd();
  }
  if (!target) return path.resolve(IS_VERCEL ? process.cwd() : baseDir);
  const expanded = target.startsWith('~/')
    ? path.join(IS_VERCEL ? process.cwd() : '/home/user', target.slice(2))
    : target;
  const resolved = path.isAbsolute(expanded)
    ? path.resolve(expanded)
    : path.resolve(IS_VERCEL ? process.cwd() : baseDir, expanded);
  if (!ALLOWED_ROOTS.some((root) => resolved.startsWith(root))) {
    throw new Error(`Path "${resolved}" is outside workspace boundary`);
  }
  return resolved;
}

export async function listDirectoryTree(dirPath, maxDepth = 3, currentDepth = 0) {
  const safePath = resolveSafePath(dirPath);
  const stat = await fs.stat(safePath);
  if (!stat.isDirectory()) {
    return {
      name: path.basename(safePath),
      path: safePath,
      type: 'file',
      size: stat.size,
      mtime: stat.mtime.toISOString(),
    };
  }

  const entries = await fs.readdir(safePath, { withFileTypes: true });
  const children = [];

  const sorted = entries
    .filter((e) => !IGNORED_DIRS.has(e.name))
    .sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 120);

  for (const entry of sorted) {
    const full = path.join(safePath, entry.name);
    if (entry.isDirectory()) {
      const node = {
        name: entry.name,
        path: full,
        type: 'directory',
        children: currentDepth < maxDepth ? (await listDirectoryTree(full, maxDepth, currentDepth + 1)).children : [],
      };
      children.push(node);
    } else {
      let size = 0;
      try {
        const s = await fs.stat(full);
        size = s.size;
      } catch {}
      children.push({
        name: entry.name,
        path: full,
        type: 'file',
        size,
        ext: path.extname(entry.name).slice(1).toLowerCase(),
      });
    }
  }

  return {
    name: path.basename(safePath) || safePath,
    path: safePath,
    type: 'directory',
    children,
  };
}

export async function readWorkspaceFile(filePath, startLine = 1, endLine = 400) {
  const safePath = resolveSafePath(filePath);
  const stat = await fs.stat(safePath);
  if (stat.isDirectory()) {
    throw new Error(`"${safePath}" is a directory, not a file`);
  }
  if (stat.size > 2 * 1024 * 1024) {
    throw new Error(`File "${safePath}" exceeds 2 MB viewer limit (${stat.size} bytes)`);
  }
  const raw = await fs.readFile(safePath, 'utf8');
  const allLines = raw.split('\n');
  const s = Math.max(1, startLine);
  const e = Math.min(allLines.length, endLine || allLines.length);
  const slice = allLines.slice(s - 1, e).join('\n');

  return {
    path: safePath,
    name: path.basename(safePath),
    ext: path.extname(safePath).slice(1).toLowerCase(),
    size: stat.size,
    totalLines: allLines.length,
    startLine: s,
    endLine: e,
    content: raw,
    excerpt: slice,
    mtime: stat.mtime.toISOString(),
  };
}

export function computeUnifiedDiff(oldText, newText, filePath = 'file') {
  const oldLines = (oldText || '').split('\n');
  const newLines = (newText || '').split('\n');
  const diffLines = [`--- a/${path.basename(filePath)}`, `+++ b/${path.basename(filePath)}`];
  const maxLen = Math.max(oldLines.length, newLines.length);
  let added = 0;
  let removed = 0;

  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      diffLines.push(`  ${oldLines[i]}`);
      i++;
      j++;
    } else if (j < newLines.length && (i >= oldLines.length || oldLines[i] !== newLines[j])) {
      if (i < oldLines.length && newLines.slice(j + 1, j + 5).includes(oldLines[i])) {
        diffLines.push(`+ ${newLines[j]}`);
        added++;
        j++;
      } else if (i < oldLines.length && oldLines.slice(i + 1, i + 5).includes(newLines[j])) {
        diffLines.push(`- ${oldLines[i]}`);
        removed++;
        i++;
      } else {
        if (i < oldLines.length) {
          diffLines.push(`- ${oldLines[i]}`);
          removed++;
          i++;
        }
        if (j < newLines.length) {
          diffLines.push(`+ ${newLines[j]}`);
          added++;
          j++;
        }
      }
    } else if (i < oldLines.length) {
      diffLines.push(`- ${oldLines[i]}`);
      removed++;
      i++;
    }
    if (diffLines.length > 600 || i + j > maxLen * 3 + 50) break;
  }

  return {
    diff: diffLines.join('\n'),
    added,
    removed,
  };
}

export async function writeWorkspaceFile(filePath, content, baseDir = DEFAULT_BASE) {
  let target = filePath;
  if (IS_VERCEL) {
    target = path.join('/tmp/verdant-workspace', path.basename(filePath));
  }
  const safePath = resolveSafePath(target, baseDir);
  let previous = '';
  let existed = false;
  try {
    previous = await fs.readFile(safePath, 'utf8');
    existed = true;
  } catch {}

  await fs.mkdir(path.dirname(safePath), { recursive: true });
  await fs.writeFile(safePath, content, 'utf8');
  const diffResult = computeUnifiedDiff(previous, content, safePath);

  return {
    path: safePath,
    existed,
    bytes: Buffer.byteLength(content, 'utf8'),
    ...diffResult,
  };
}

export async function editWorkspaceFile(filePath, oldText, newText, baseDir = DEFAULT_BASE) {
  const safePath = resolveSafePath(filePath, baseDir);
  const current = await fs.readFile(safePath, 'utf8');
  if (!current.includes(oldText)) {
    throw new Error(`Could not find target snippet in ${safePath}`);
  }
  const updated = current.replace(oldText, newText);
  await fs.writeFile(safePath, updated, 'utf8');
  const diffResult = computeUnifiedDiff(current, updated, safePath);
  return {
    path: safePath,
    bytes: Buffer.byteLength(updated, 'utf8'),
    ...diffResult,
  };
}

export async function searchCodebase(dirPath, query, maxMatches = 60) {
  const safePath = resolveSafePath(dirPath);
  if (!query || !query.trim()) return { query, root: safePath, matches: [] };
  const matches = [];
  const lowerQuery = query.toLowerCase();

  async function walk(current, depth = 0) {
    if (depth > 5 || matches.length >= maxMatches) return;
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (matches.length >= maxMatches) break;
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else {
        try {
          const stat = await fs.stat(full);
          if (stat.size > 350_000) continue;
          const text = await fs.readFile(full, 'utf8');
          if (text.includes('\u0000')) continue;
          const lines = text.split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(lowerQuery)) {
              matches.push({
                path: full,
                relativePath: path.relative(safePath, full),
                line: i + 1,
                preview: lines[i].trim().slice(0, 220),
              });
              if (matches.length >= maxMatches) break;
            }
          }
        } catch {}
      }
    }
  }

  await walk(safePath);
  return { query, root: safePath, count: matches.length, matches };
}

const BLOCKED_CMD_PATTERNS = [/rm\s+-rf\s+\/($|\s)/, /mkfs/, /shutdown/, /reboot/, /:\(\)\{/];

export async function runShellCommand(command, cwd = DEFAULT_BASE, timeoutMs = 15000) {
  const safeCwd = resolveSafePath(cwd);
  for (const pat of BLOCKED_CMD_PATTERNS) {
    if (pat.test(command)) {
      throw new Error('Command blocked by workspace safety policy');
    }
  }
  const start = Date.now();
  try {
    const { stdout, stderr } = await execAsync(command, {
      cwd: safeCwd,
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    return {
      command,
      cwd: safeCwd,
      exitCode: 0,
      stdout: stdout.slice(0, 25000),
      stderr: stderr.slice(0, 10000),
      durationMs: Date.now() - start,
    };
  } catch (err) {
    return {
      command,
      cwd: safeCwd,
      exitCode: typeof err.code === 'number' ? err.code : 1,
      stdout: (err.stdout || '').slice(0, 25000),
      stderr: (err.stderr || err.message || '').slice(0, 10000),
      durationMs: Date.now() - start,
    };
  }
}

export async function getGitInfo(cwd = DEFAULT_BASE) {
  const safeCwd = resolveSafePath(cwd);
  const check = await runShellCommand('git rev-parse --is-inside-work-tree', safeCwd, 5000);
  if (check.exitCode !== 0) {
    return { isRepo: false, cwd: safeCwd, branch: null, status: [], log: [], diffStat: '' };
  }
  const [branchRes, statusRes, logRes, diffRes] = await Promise.all([
    runShellCommand('git rev-parse --abbrev-ref HEAD', safeCwd, 5000),
    runShellCommand('git status --short', safeCwd, 5000),
    runShellCommand('git log -n 8 --pretty=format:"%h|%an|%ar|%s"', safeCwd, 5000),
    runShellCommand('git diff --stat', safeCwd, 5000),
  ]);
  return {
    isRepo: true,
    cwd: safeCwd,
    branch: branchRes.stdout.trim(),
    status: statusRes.stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => ({ code: line.slice(0, 2).trim(), file: line.slice(3).trim() })),
    log: logRes.stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, author, when, ...msg] = line.split('|');
        return { hash, author, when, message: msg.join('|') };
      }),
    diffStat: diffRes.stdout.trim(),
  };
}

export async function webFetchUrl(url) {
  const start = Date.now();
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http/https URLs are supported');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'VerdantDesktop/1.0 (+https://verdant.local)' },
    });
    const contentType = res.headers.get('content-type') || '';
    const raw = await res.text();
    const titleMatch = raw.match(/<title[^>]*>([^<]+)<\/title>/i);
    const stripped = contentType.includes('html')
      ? raw
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : raw;
    return {
      url,
      status: res.status,
      contentType,
      title: titleMatch ? titleMatch[1].trim() : parsed.hostname,
      excerpt: stripped.slice(0, 6000),
      length: stripped.length,
      durationMs: Date.now() - start,
    };
  } finally {
    clearTimeout(timer);
  }
}

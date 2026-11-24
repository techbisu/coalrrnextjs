import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { execSync } from 'child_process';

const message = process.argv[2];
if (!message) {
  console.error('Commit message required');
  process.exit(1);
}

// 1. Get staged entries
const output = execSync('git ls-files -s', { encoding: 'utf8' });
const lines = output.trim().split(/\r?\n/).filter(Boolean);

// Build file tree hierarchy
const root = {};
for (const line of lines) {
  const match = line.match(/^(\d+)\s+([0-9a-f]{40})\s+\d+\t(.+)$/);
  if (!match) continue;
  const [, mode, sha, filePath] = match;
  const parts = filePath.split('/');
  let curr = root;
  for (let i = 0; i < parts.length - 1; i++) {
    curr[parts[i]] = curr[parts[i]] || {};
    curr = curr[parts[i]];
  }
  curr[parts[parts.length - 1]] = { mode, sha };
}

function writeObject(type, content) {
  const header = Buffer.from(`${type} ${content.length}\0`);
  const full = Buffer.concat([header, content]);
  const sha = crypto.createHash('sha1').update(full).digest('hex');
  const dir = path.join('.git', 'objects', sha.slice(0, 2));
  const file = path.join(dir, sha.slice(2));
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, zlib.deflateSync(full));
  }
  return sha;
}

function buildTree(node) {
  // In Git, sort rule: directory entries sort as if their name ends with '/'
  const entries = Object.keys(node).sort((a, b) => {
    const isDirA = !node[a].sha;
    const isDirB = !node[b].sha;
    const nameA = isDirA ? a + '/' : a;
    const nameB = isDirB ? b + '/' : b;
    return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
  });

  const buffers = [];
  for (const name of entries) {
    const item = node[name];
    if (item.sha) {
      const modeStr = item.mode.startsWith('0') ? item.mode.slice(1) : item.mode;
      buffers.push(Buffer.from(`${modeStr} ${name}\0`));
      buffers.push(Buffer.from(item.sha, 'hex'));
    } else {
      const subTreeSha = buildTree(item);
      buffers.push(Buffer.from(`40000 ${name}\0`));
      buffers.push(Buffer.from(subTreeSha, 'hex'));
    }
  }

  const content = Buffer.concat(buffers);
  return writeObject('tree', content);
}

const rootTreeSha = buildTree(root);

// 2. Read current HEAD and branch
const headRef = fs.readFileSync(path.join('.git', 'HEAD'), 'utf8').trim();
let branchPath = null;
let parentCommit = null;

if (headRef.startsWith('ref: ')) {
  const ref = headRef.slice(5).trim();
  branchPath = path.join('.git', ref);
  if (fs.existsSync(branchPath)) {
    parentCommit = fs.readFileSync(branchPath, 'utf8').trim();
  }
} else {
  parentCommit = headRef;
}

const now = Math.floor(Date.now() / 1000);
const tz = '+0530';
const authorStr = `techbisu <bisubhai.bn@gmail.com> ${now} ${tz}`;

const commitLines = [
  `tree ${rootTreeSha}`,
  ...(parentCommit ? [`parent ${parentCommit}`] : []),
  `author ${authorStr}`,
  `committer ${authorStr}`,
  '',
  message,
  ''
];

const commitContent = Buffer.from(commitLines.join('\n'));
const commitSha = writeObject('commit', commitContent);

// Update branch ref
if (branchPath) {
  fs.writeFileSync(branchPath, commitSha + '\n');
} else {
  fs.writeFileSync(path.join('.git', 'HEAD'), commitSha + '\n');
}

// Update reflog if present
const reflogPath = branchPath ? path.join('.git', 'logs', headRef.slice(5).trim()) : null;
const headLogPath = path.join('.git', 'logs', 'HEAD');
const logEntry = `${parentCommit || '0000000000000000000000000000000000000000'} ${commitSha} ${authorStr}\tcommit: ${message}\n`;

if (reflogPath && fs.existsSync(path.dirname(reflogPath))) {
  fs.appendFileSync(reflogPath, logEntry);
}
if (fs.existsSync(headLogPath)) {
  fs.appendFileSync(headLogPath, logEntry);
}

const shortSha = commitSha.slice(0, 8);
const branchName = headRef.startsWith('ref: refs/heads/') ? headRef.slice(16).trim() : 'HEAD';
console.log(`[${branchName} ${shortSha}] ${message}`);

#!/usr/bin/env node
/**
 * 一条命令同时启动后端 (8787) 与前端开发服务器 (5173)。
 * 任一进程退出时，另一个也会被关闭。
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const targets = [
  { name: 'server', args: ['--workspace', 'server', 'run', 'dev'], color: '\u001b[36m' },
  { name: 'web   ', args: ['--workspace', 'web', 'run', 'dev'], color: '\u001b[35m' },
];

const children = [];
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed && child.exitCode === null) {
      try {
        if (isWin) {
          spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
        } else {
          child.kill('SIGTERM');
        }
      } catch {
        /* ignore */
      }
    }
  }
  setTimeout(() => process.exit(code), 300);
}

for (const target of targets) {
  const child = spawn(npmCmd, target.args, {
    cwd: root,
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);

  const prefix = `${target.color}[${target.name}]\u001b[0m `;
  const forward = (stream, out) => {
    let buffer = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) out.write(prefix + line + '\n');
    });
  };
  forward(child.stdout, process.stdout);
  forward(child.stderr, process.stderr);

  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.log(`${prefix}已退出 (code ${code})，正在关闭其它进程…`);
      shutdown(code ?? 0);
    }
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

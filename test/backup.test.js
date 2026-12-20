import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';

const execFileAsync = promisify(execFile);
const backupScript = fileURLToPath(new URL('../scripts/backup.js', import.meta.url));

test('backup.js creates consistent WAL snapshot including committed WAL rows while another write transaction is open', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'berangkatpas-backup-wal-'));
  const srcPath = join(dir, 'live.db');
  const outPath = join(dir, 'snapshot.db');
  let live;
  try {
    live = openDb(srcPath);
    live.prepare('INSERT INTO users(id,email,password_hash,created_at) VALUES(?,?,?,?)')
      .run('u1', 'backup1@example.com', 'hash', '2026-12-16T00:00:00Z');
    live.prepare('INSERT INTO users(id,email,password_hash,created_at) VALUES(?,?,?,?)')
      .run('u2', 'backup2@example.com', 'hash', '2026-12-16T00:01:00Z');

    // Open an uncommitted write transaction while backup runs
    live.exec('BEGIN IMMEDIATE;');
    live.prepare('INSERT INTO users(id,email,password_hash,created_at) VALUES(?,?,?,?)')
      .run('u3', 'uncommitted@example.com', 'hash', '2026-12-16T00:02:00Z');

    const { stdout } = await execFileAsync(process.execPath, [backupScript, outPath], {
      env: { ...process.env, DB_PATH: srcPath }
    });
    live.exec('ROLLBACK;');

    assert.equal(stdout.trim(), resolve(outPath));

    const snap = new DatabaseSync(outPath, { readOnly: true });
    try {
      const users = snap.prepare('SELECT id, email FROM users ORDER BY id').all();
      assert.deepEqual(
        users.map((u) => ({ id: u.id, email: u.email })),
        [
          { id: 'u1', email: 'backup1@example.com' },
          { id: 'u2', email: 'backup2@example.com' }
        ]
      );
    } finally {
      snap.close();
    }
  } finally {
    if (live) live.close();
    if (!resolve(dir).startsWith(resolve(tmpdir()) + sep)) throw new Error('Unsafe temp cleanup path');
    rmSync(dir, { recursive: true, force: true });
  }
});

test('backup.js waits via busy_timeout when database is temporarily locked', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'berangkatpas-backup-lock-'));
  const srcPath = join(dir, 'locked.db');
  const outPath = join(dir, 'snapshot.db');
  let holder;
  try {
    holder = new DatabaseSync(srcPath);
    holder.exec('CREATE TABLE items (id TEXT PRIMARY KEY); INSERT INTO items VALUES (\'a\');');
    holder.exec('BEGIN EXCLUSIVE;');
    holder.exec('INSERT INTO items VALUES (\'b\');');

    const backupPromise = execFileAsync(process.execPath, [backupScript, outPath], {
      env: { ...process.env, DB_PATH: srcPath }
    });

    await new Promise((r) => setTimeout(r, 200));
    holder.exec('COMMIT;');

    const { stdout } = await backupPromise;
    assert.equal(stdout.trim(), resolve(outPath));

    const snap = new DatabaseSync(outPath, { readOnly: true });
    try {
      const rows = snap.prepare('SELECT id FROM items ORDER BY id').all();
      assert.deepEqual(rows.map((r) => r.id), ['a', 'b']);
    } finally {
      snap.close();
    }
  } finally {
    if (holder) holder.close();
    if (!resolve(dir).startsWith(resolve(tmpdir()) + sep)) throw new Error('Unsafe temp cleanup path');
    rmSync(dir, { recursive: true, force: true });
  }
});

'use strict';

const path = require('node:path');
const crypto = require('node:crypto');

const TURSO_URL = (process.env.TURSO_DATABASE_URL || '').trim();
const TURSO_TOKEN = (process.env.TURSO_AUTH_TOKEN || '').trim();
const USE_TURSO = Boolean(TURSO_URL);
const DB_PATH = process.env.OBOROT_DB || path.join(__dirname, 'oborot.db');

let localDb = null;
let tursoClient = null;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

async function queryAll(sql, args = []) {
  if (USE_TURSO) {
    const res = await tursoClient.execute({ sql, args });
    return res.rows;
  }
  return localDb.prepare(sql).all(...args);
}

async function queryOne(sql, args = []) {
  if (USE_TURSO) {
    const res = await tursoClient.execute({ sql, args });
    return res.rows[0] || null;
  }
  return localDb.prepare(sql).get(...args) || null;
}

async function execStmt(sql, args = []) {
  if (USE_TURSO) {
    return tursoClient.execute({ sql, args });
  }
  return localDb.prepare(sql).run(...args);
}

async function runBatch(statements) {
  if (USE_TURSO) {
    await tursoClient.batch(statements, 'write');
  } else {
    localDb.exec('BEGIN');
    try {
      for (const st of statements) {
        localDb.prepare(st.sql).run(...(st.args || []));
      }
      localDb.exec('COMMIT');
    } catch (err) {
      localDb.exec('ROLLBACK');
      throw err;
    }
  }
}

async function tableHasColumn(table, col) {
  const cols = await queryAll(`PRAGMA table_info(${table})`);
  return cols.some(c => c.name === col);
}

async function initDb() {
  if (USE_TURSO) {
    const { createClient } = require('@libsql/client');
    tursoClient = createClient({
      url: TURSO_URL,
      authToken: TURSO_TOKEN || undefined
    });
  } else {
    const { DatabaseSync } = require('node:sqlite');
    localDb = new DatabaseSync(DB_PATH);
    localDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  }

  const baseTables = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`
  ];
  for (const sql of baseTables) await execStmt(sql);

  /* Миграция старых таблиц (если были созданы без user_id) */
  const txCols = await queryAll('PRAGMA table_info(transactions)');
  if (txCols.length === 0) {
    await execStmt(`CREATE TABLE transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      amount REAL NOT NULL CHECK (amount > 0),
      category_id TEXT NOT NULL,
      title TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      recurring INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`);
  } else if (!(await tableHasColumn('transactions', 'user_id'))) {
    await execStmt(`ALTER TABLE transactions ADD COLUMN user_id TEXT NOT NULL DEFAULT ''`);
  }
  await execStmt(`CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date)`);
  await execStmt(`CREATE INDEX IF NOT EXISTS idx_tx_user_type ON transactions(user_id, type)`);

  const viewsCols = await queryAll('PRAGMA table_info(saved_views)');
  if (viewsCols.length === 0) {
    await execStmt(`CREATE TABLE saved_views (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      locked INTEGER NOT NULL DEFAULT 0,
      filters_json TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, id)
    )`);
  } else if (!(await tableHasColumn('saved_views', 'user_id'))) {
    await runBatch([
      { sql: `CREATE TABLE saved_views_v2 (
        user_id TEXT NOT NULL,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        locked INTEGER NOT NULL DEFAULT 0,
        filters_json TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, id)
      )`, args: [] },
      { sql: `INSERT INTO saved_views_v2 (user_id, id, name, locked, filters_json, position)
              SELECT '', id, name, locked, filters_json, position FROM saved_views`, args: [] },
      { sql: `DROP TABLE saved_views`, args: [] },
      { sql: `ALTER TABLE saved_views_v2 RENAME TO saved_views`, args: [] }
    ]);
  }

  const settingsCols = await queryAll('PRAGMA table_info(settings)');
  if (settingsCols.length === 0) {
    await execStmt(`CREATE TABLE settings (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (user_id, key)
    )`);
  } else if (!(await tableHasColumn('settings', 'user_id'))) {
    await runBatch([
      { sql: `CREATE TABLE settings_v2 (
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (user_id, key)
      )`, args: [] },
      { sql: `INSERT INTO settings_v2 (user_id, key, value)
              SELECT '', key, value FROM settings`, args: [] },
      { sql: `DROP TABLE settings`, args: [] },
      { sql: `ALTER TABLE settings_v2 RENAME TO settings`, args: [] }
    ]);
  }
}

function getMode() {
  return USE_TURSO ? 'turso' : 'sqlite';
}

function getLocation() {
  return USE_TURSO ? TURSO_URL : DB_PATH;
}

/* ───────────────────────── пользователи и сессии ───────────────────────── */
async function registerUser({ username, password, displayName }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  const cleanName = String(displayName || '').trim() || cleanUser;

  if (cleanUser.length < 3 || cleanUser.length > 40) {
    throw new Error('Логин должен быть от 3 до 40 символов');
  }
  if (!/^[a-z0-9_.-]+$/i.test(cleanUser)) {
    throw new Error('Логин может содержать только латиницу, цифры и . _ -');
  }
  if (cleanPass.length < 4 || cleanPass.length > 100) {
    throw new Error('Пароль должен быть от 4 до 100 символов');
  }

  const exists = await queryOne('SELECT id FROM users WHERE username = ?', [cleanUser]);
  if (exists) {
    const err = new Error('Пользователь с таким логином уже существует');
    err.status = 409;
    throw err;
  }

  const user = {
    id: 'u_' + crypto.randomBytes(8).toString('hex'),
    username: cleanUser,
    displayName: cleanName.slice(0, 50),
    createdAt: new Date().toISOString()
  };

  await execStmt(
    `INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
    [user.id, user.username, user.displayName, hashPassword(cleanPass), user.createdAt]
  );

  return user;
}

async function authenticateUser({ username, password }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  if (!cleanUser || !cleanPass) return null;

  const row = await queryOne('SELECT * FROM users WHERE username = ?', [cleanUser]);
  if (!row || !verifyPassword(cleanPass, row.password_hash)) return null;

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name
  };
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  await execStmt(
    `INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`,
    [token, userId, now.toISOString(), expires.toISOString()]
  );
  return token;
}

async function getUserBySession(token) {
  if (!token) return null;
  const row = await queryOne(
    `SELECT u.id, u.username, u.display_name, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ?`,
    [token]
  );
  if (!row) return null;
  if (row.expires_at && row.expires_at < new Date().toISOString()) {
    await execStmt('DELETE FROM sessions WHERE token = ?', [token]);
    return null;
  }
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name
  };
}

async function deleteSession(token) {
  if (!token) return;
  await execStmt('DELETE FROM sessions WHERE token = ?', [token]);
}

/* ───────────────────────── данные пользователя ───────────────────────── */
async function getSetting(userId, key, fallback) {
  const row = await queryOne('SELECT value FROM settings WHERE user_id = ? AND key = ?', [userId, key]);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}

async function setSetting(userId, key, val) {
  await execStmt(
    `INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
    [userId, key, JSON.stringify(val)]
  );
}

function rowToTx(r) {
  return {
    id: r.id,
    type: r.type,
    amount: Number(r.amount),
    categoryId: r.category_id,
    title: r.title,
    note: r.note || '',
    date: r.date,
    recurring: !!Number(r.recurring),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

async function getState(userId) {
  const seeded = await getSetting(userId, 'seeded', false);
  if (!seeded) return null;

  const rows = await queryAll(
    'SELECT * FROM transactions WHERE user_id = ? ORDER BY sort_order ASC, date DESC',
    [userId]
  );
  const tx = rows.map(rowToTx);
  const manualOrder = rows.map(r => r.id);

  const viewRows = await queryAll(
    'SELECT * FROM saved_views WHERE user_id = ? ORDER BY position ASC',
    [userId]
  );
  const views = viewRows.map(v => ({
    id: v.id,
    name: v.name,
    ...(Number(v.locked) ? { locked: true } : {}),
    f: JSON.parse(v.filters_json)
  }));

  return {
    tx,
    manualOrder,
    views,
    budget: await getSetting(userId, 'budget', 100000),
    sound: await getSetting(userId, 'sound', true),
    sort: await getSetting(userId, 'sort', 'date-desc'),
    welcomeSeen: await getSetting(userId, 'welcomeSeen', false)
  };
}

async function saveState(userId, data) {
  const txList = Array.isArray(data.tx) ? data.tx : [];
  const order = Array.isArray(data.manualOrder) ? data.manualOrder : [];
  const orderMap = new Map(order.map((id, i) => [id, i]));
  const views = Array.isArray(data.views) ? data.views : [];

  const statements = [];
  statements.push({ sql: 'DELETE FROM transactions WHERE user_id = ?', args: [userId] });

  txList.forEach((t, idx) => {
    if (!t || !t.id || (t.type !== 'income' && t.type !== 'expense')) return;
    const amt = Number(t.amount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const sortIdx = orderMap.has(t.id) ? orderMap.get(t.id) : (order.length + idx);
    statements.push({
      sql: `INSERT INTO transactions (id, user_id, type, amount, category_id, title, note, date, recurring, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        String(t.id),
        userId,
        t.type,
        Math.round(amt * 100) / 100,
        String(t.categoryId || ''),
        String(t.title || '').slice(0, 80),
        String(t.note || '').slice(0, 200),
        String(t.date || ''),
        t.recurring ? 1 : 0,
        sortIdx,
        String(t.createdAt || new Date().toISOString()),
        String(t.updatedAt || new Date().toISOString())
      ]
    });
  });

  statements.push({ sql: 'DELETE FROM saved_views WHERE user_id = ?', args: [userId] });
  views.forEach((v, i) => {
    if (!v || !v.id) return;
    statements.push({
      sql: `INSERT INTO saved_views (user_id, id, name, locked, filters_json, position) VALUES (?, ?, ?, ?, ?, ?)`,
      args: [userId, String(v.id), String(v.name || ''), v.locked ? 1 : 0, JSON.stringify(v.f || {}), i]
    });
  });

  const upsertSetting = (k, v) => statements.push({
    sql: `INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
    args: [userId, k, JSON.stringify(v)]
  });
  if (typeof data.budget === 'number' && data.budget > 0) upsertSetting('budget', data.budget);
  if (typeof data.sound === 'boolean') upsertSetting('sound', data.sound);
  if (typeof data.sort === 'string') upsertSetting('sort', data.sort);
  if (typeof data.welcomeSeen === 'boolean') upsertSetting('welcomeSeen', data.welcomeSeen);
  upsertSetting('seeded', true);

  await runBatch(statements);
}

async function listTransactions(userId) {
  const rows = await queryAll(
    'SELECT * FROM transactions WHERE user_id = ? ORDER BY sort_order ASC, date DESC',
    [userId]
  );
  return rows.map(rowToTx);
}

async function createTransaction(userId, t) {
  const now = new Date().toISOString();
  const id = String(t.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7)));
  const amount = Math.round(Number(t.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999) throw new Error('Invalid amount');
  if (t.type !== 'income' && t.type !== 'expense') throw new Error('Invalid type');
  const title = String(t.title || '').trim().slice(0, 80);
  if (!title) throw new Error('Title is required');

  await execStmt('UPDATE transactions SET sort_order = sort_order + 1 WHERE user_id = ?', [userId]);
  await execStmt(
    `INSERT INTO transactions (id, user_id, type, amount, category_id, title, note, date, recurring, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [id, userId, t.type, amount, String(t.categoryId || ''), title, String(t.note || '').slice(0, 200), String(t.date || ''), t.recurring ? 1 : 0, now, now]
  );
  await setSetting(userId, 'seeded', true);
  return rowToTx(await queryOne('SELECT * FROM transactions WHERE user_id = ? AND id = ?', [userId, id]));
}

async function updateTransaction(userId, id, patch) {
  const existing = await queryOne('SELECT * FROM transactions WHERE user_id = ? AND id = ?', [userId, id]);
  if (!existing) return null;
  const next = {
    type: patch.type ?? existing.type,
    amount: patch.amount !== undefined ? Math.round(Number(patch.amount) * 100) / 100 : Number(existing.amount),
    categoryId: patch.categoryId ?? existing.category_id,
    title: patch.title !== undefined ? String(patch.title).trim().slice(0, 80) : existing.title,
    note: patch.note !== undefined ? String(patch.note).slice(0, 200) : existing.note,
    date: patch.date ?? existing.date,
    recurring: patch.recurring !== undefined ? (patch.recurring ? 1 : 0) : Number(existing.recurring),
    updatedAt: new Date().toISOString()
  };
  if (!Number.isFinite(next.amount) || next.amount <= 0) throw new Error('Invalid amount');
  if (!next.title) throw new Error('Title is required');

  await execStmt(
    `UPDATE transactions
     SET type = ?, amount = ?, category_id = ?, title = ?, note = ?, date = ?, recurring = ?, updated_at = ?
     WHERE user_id = ? AND id = ?`,
    [next.type, next.amount, next.categoryId, next.title, next.note, next.date, next.recurring, next.updatedAt, userId, id]
  );
  return rowToTx(await queryOne('SELECT * FROM transactions WHERE user_id = ? AND id = ?', [userId, id]));
}

async function deleteTransaction(userId, id) {
  const res = await execStmt('DELETE FROM transactions WHERE user_id = ? AND id = ?', [userId, id]);
  const changes = USE_TURSO ? res.rowsAffected : res.changes;
  return changes > 0;
}

module.exports = {
  initDb,
  getMode,
  getLocation,
  registerUser,
  authenticateUser,
  createSession,
  getUserBySession,
  deleteSession,
  getState,
  saveState,
  listTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  setSetting
};

require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Database abstraction: Supabase if configured, otherwise local SQLite
let useSupabase = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
let supabase = null;
let db = null;

if (useSupabase) {
  const { createClient } = require('@supabase/supabase-js');
  supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false }
  });
  console.log('Database mode: Supabase PostgreSQL');
} else {
  const Database = require('better-sqlite3');
  const dataDir = path.join(__dirname, 'data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  db = new Database(path.join(dataDir, 'rsvps.db'));
  db.exec(`
    CREATE TABLE IF NOT EXISTS rsvps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      attendance TEXT NOT NULL CHECK(attendance IN ('Келемін', 'Келе алмаймын')),
      guest_count INTEGER NOT NULL DEFAULT 1,
      message TEXT DEFAULT '',
      created_at TEXT NOT NULL
    )
  `);
  console.log('Database mode: Local SQLite (data/rsvps.db)');
}

// Signed HMAC session token helpers
function createToken() {
  const exp = Date.now() + 1000 * 60 * 60 * 12; // 12 hours
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.role === 'admin' && data.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!verifyToken(token)) {
    return res.status(401).json({ error: 'Рұқсат жоқ. Қайта кіріңіз.' });
  }
  next();
}

// Public RSVP submission endpoint
app.post('/api/rsvp', async (req, res) => {
  try {
    const fullName = String(req.body.fullName || '').trim().slice(0, 120);
    const attendance = String(req.body.attendance || '').trim();
    const rawCount = Number(req.body.guestCount);
    const message = String(req.body.message || '').trim().slice(0, 1000);

    if (!fullName) {
      return res.status(400).json({ error: 'Аты-жөніңізді енгізіңіз.' });
    }
    if (!['Келемін', 'Келе алмаймын'].includes(attendance)) {
      return res.status(400).json({ error: 'Қатысу мәртебесін таңдаңыз.' });
    }

    const guestCount = attendance === 'Келемін'
      ? Math.max(1, Math.min(50, Number.isFinite(rawCount) ? Math.floor(rawCount) : 1))
      : 0;

    const createdAt = new Date().toISOString();

    if (useSupabase) {
      const { error } = await supabase.from('rsvps').insert([{
        full_name: fullName,
        attendance,
        guest_count: guestCount,
        message,
        created_at: createdAt
      }]);
      if (error) throw error;
    } else {
      const stmt = db.prepare(
        'INSERT INTO rsvps (full_name, attendance, guest_count, message, created_at) VALUES (?, ?, ?, ?, ?)'
      );
      stmt.run(fullName, attendance, guestCount, message, createdAt);
    }

    res.status(201).json({ ok: true, message: 'Жауабыңыз қабылданды. Рақмет!' });
  } catch (err) {
    console.error('RSVP error:', err);
    res.status(500).json({ error: 'Сервер қатесі орын алды.' });
  }
});

// Admin login endpoint
app.post('/api/admin/login', (req, res) => {
  if (!ADMIN_PASSWORD) {
    return res.status(500).json({ error: 'Серверде ADMIN_PASSWORD орнатылмаған.' });
  }
  const password = String(req.body.password || '');
  const a = Buffer.from(password);
  const b = Buffer.from(ADMIN_PASSWORD);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Құпия сөз қате.' });
  }
  res.json({ token: createToken() });
});

// Admin fetch all RSVPs
app.get('/api/admin/rsvps', requireAdmin, async (req, res) => {
  try {
    let rows = [];
    if (useSupabase) {
      const { data, error } = await supabase
        .from('rsvps')
        .select('id, full_name, attendance, guest_count, message, created_at')
        .order('created_at', { ascending: false });
      if (error) throw error;
      rows = data || [];
    } else {
      rows = db.prepare(
        'SELECT id, full_name, attendance, guest_count, message, created_at FROM rsvps ORDER BY created_at DESC'
      ).all();
    }

    const mapped = rows.map(r => ({
      id: r.id,
      fullName: r.full_name,
      attendance: r.attendance,
      guestCount: r.guest_count,
      message: r.message || '',
      createdAt: r.created_at
    }));

    res.json({ rsvps: mapped });
  } catch (err) {
    console.error('Admin fetch error:', err);
    res.status(500).json({ error: 'Деректерді жүктеу қатесі.' });
  }
});

// Admin CSV export
app.get('/api/admin/export.csv', requireAdmin, async (req, res) => {
  try {
    let rows = [];
    if (useSupabase) {
      const { data, error } = await supabase
        .from('rsvps')
        .select('full_name, attendance, guest_count, message, created_at')
        .order('created_at', { ascending: false });
      if (error) throw error;
      rows = data || [];
    } else {
      rows = db.prepare(
        'SELECT full_name, attendance, guest_count, message, created_at FROM rsvps ORDER BY created_at DESC'
      ).all();
    }

    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Аты-жөні', 'Жауабы', 'Қонақтар саны', 'Тілегі', 'Жіберілген уақыты (Asia/Almaty)'];
    const lines = [header.map(esc).join(',')];

    for (const r of rows) {
      const almatyTime = new Date(r.created_at).toLocaleString('kk-KZ', {
        timeZone: 'Asia/Almaty',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
      lines.push([r.full_name, r.attendance, r.guest_count, r.message || '', almatyTime].map(esc).join(','));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nurbakhyt-63-rsvp.csv"');
    res.send('\uFEFF' + lines.join('\r\n'));
  } catch (err) {
    console.error('CSV export error:', err);
    res.status(500).json({ error: 'CSV экспорт қатесі.' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

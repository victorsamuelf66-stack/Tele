import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const DEFAULT_API_ID = process.env.API_ID ? Number(process.env.API_ID) : null;
const DEFAULT_API_HASH = process.env.API_HASH || '';

const sessions = new Map();
let activeClient = null;
let activeSessionString = process.env.STRING_SESSION || '';

function normalizePeer(raw) {
  const s = String(raw ?? '').trim();
  if (/^-?\d+$/.test(s)) {
    const n = Number(s);
    return Number.isSafeInteger(n) ? n : BigInt(s);
  }
  return s;
}

async function ensureConnected(apiId, apiHash, sessionString) {
  const id = Number(apiId || DEFAULT_API_ID);
  const hash = apiHash || DEFAULT_API_HASH;
  const session = (sessionString && String(sessionString).trim()) || activeSessionString;

  if (!id || !hash) {
    throw new Error('API_ID e API_HASH são obrigatórios.');
  }
  if (!session) {
    throw new Error('Sessão do Telegram ausente. Faça login ou defina STRING_SESSION.');
  }

  if (activeClient && activeClient.connected && session === activeSessionString) {
    return activeClient;
  }

  const client = new TelegramClient(new StringSession(session), id, hash, {
    connectionRetries: 5,
  });

  await client.connect();
  activeClient = client;
  activeSessionString = session;
  return client;
}

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'Telegram Userbot Backend (Node.js + GramJS)',
    connected: Boolean(activeClient && activeClient.connected),
    hasSession: Boolean(activeSessionString),
  });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, status: 'online', hasSession: Boolean(activeSessionString) });
});

app.post('/api/user/send-code', async (req, res) => {
  try {
    const { apiId, apiHash, phone } = req.body || {};
    const id = Number(apiId || DEFAULT_API_ID);
    const hash = apiHash || DEFAULT_API_HASH;

    if (!id || !hash || !phone) {
      return res.status(400).json({ ok: false, error: 'Informe apiId, apiHash e phone.' });
    }

    const client = new TelegramClient(new StringSession(''), id, hash, {
      connectionRetries: 5,
    });
    await client.connect();

    const result = await client.sendCode({ apiId: id, apiHash: hash }, String(phone).trim());
    sessions.set(String(phone).trim(), {
      client,
      apiId: id,
      apiHash: hash,
      phoneCodeHash: result.phoneCodeHash,
    });

    res.json({
      ok: true,
      phone: String(phone).trim(),
      phoneCodeHash: result.phoneCodeHash,
      message: 'Código enviado para o seu aplicativo do Telegram.',
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.errorMessage || err.message });
  }
});

app.post('/api/user/sign-in', async (req, res) => {
  try {
    const { phone, code, password, phoneCodeHash } = req.body || {};
    const key = String(phone || '').trim();
    const pending = sessions.get(key);

    if (!pending) {
      return res.status(400).json({ ok: false, error: 'Sessão de login não encontrada. Solicite o código novamente.' });
    }

    const { client, apiId, apiHash } = pending;

    await client.start({
      phoneNumber: async () => key,
      phoneCode: async () => String(code || '').trim(),
      password: async () => String(password || ''),
      onError: (err) => { throw err; },
    });

    const sessionString = client.session.save();
    activeClient = client;
    activeSessionString = sessionString;
    sessions.delete(key);

    const me = await client.getMe();

    res.json({
      ok: true,
      sessionString,
      user: {
        id: me.id?.toString(),
        firstName: me.firstName || '',
        username: me.username || '',
        phone: me.phone || key,
      },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.errorMessage || err.message });
  }
});

app.post('/api/user/dialogs', async (req, res) => {
  try {
    const { apiId, apiHash, sessionString } = req.body || {};
    const client = await ensureConnected(apiId, apiHash, sessionString);
    const dialogs = await client.getDialogs({ limit: 200 });

    const groups = dialogs
      .filter((d) => d.isGroup || d.isChannel)
      .map((d) => ({
        id: d.id?.toString(),
        title: d.title || 'Sem título',
        isGroup: Boolean(d.isGroup),
        isChannel: Boolean(d.isChannel),
      }));

    res.json({ ok: true, groups });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.errorMessage || err.message });
  }
});

app.post('/api/user/send', async (req, res) => {
  try {
    const body = req.body || {};
    const rawTarget = body.chatId ?? body.groupId ?? body.peerId ?? body.target;
    const message = body.message ?? body.text;

    if (!rawTarget || !message) {
      return res.status(400).json({ ok: false, error: 'Informe chatId e message.' });
    }

    const client = await ensureConnected(body.apiId, body.apiHash, body.sessionString);
    const peer = normalizePeer(rawTarget);

    let entity;
    try {
      entity = await client.getEntity(peer);
    } catch {
      const dialogs = await client.getDialogs({ limit: 200 });
      const rawStr = String(rawTarget).trim();
      const found = dialogs.find(
        (d) => String(d.id) === rawStr || String(d.entity?.id) === rawStr
      );
      if (!found) {
        throw new Error('Grupo/canal não encontrado nos diálogos da conta.');
      }
      entity = found.inputEntity;
    }

    const sent = await client.sendMessage(entity, { message: String(message) });
    res.json({ ok: true, messageId: sent.id, chatId: String(rawTarget).trim() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.errorMessage || err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor Userbot GramJS rodando na porta ${PORT}`);
});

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

async function ensureConnected(apiId, apiHash, sessionString) {
  const id = Number(apiId || DEFAULT_API_ID);
  const hash = apiHash || DEFAULT_API_HASH;
  const session = sessionString ?? activeSessionString;

  if (!id || !hash) {
    throw new Error('API_ID e API_HASH são obrigatórios.');
  }

  if (activeClient && activeClient.connected && session === activeSessionString) {
    return activeClient;
  }

  const stringSession = new StringSession(session || '');
  const client = new TelegramClient(stringSession, id, hash, {
    connectionRetries: 5,
  });

  await client.connect();
  activeClient = client;
  activeSessionString = session || '';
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
  res.json({ ok: true, status: 'online' });
});

app.post('/api/user/send-code', async (req, res) => {
  try {
    const { apiId, apiHash, phone } = req.body;
    const id = Number(apiId || DEFAULT_API_ID);
    const hash = apiHash || DEFAULT_API_HASH;

    if (!id || !hash || !phone) {
      return res.status(400).json({ ok: false, error: 'Informe apiId, apiHash e phone.' });
    }

    const stringSession = new StringSession('');
    const client = new TelegramClient(stringSession, id, hash, {
      connectionRetries: 5,
    });
    await client.connect();

    const result = await client.sendCode({ apiId: id, apiHash: hash }, phone);
    sessions.set(phone, { client, apiId: id, apiHash: hash, phoneCodeHash: result.phoneCodeHash });

    res.json({
      ok: true,
      phone,
      phoneCodeHash: result.phoneCodeHash,
      message: 'Código enviado para o seu aplicativo do Telegram.',
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/user/sign-in', async (req, res) => {
  try {
    const { phone, code, password, phoneCodeHash } = req.body;
    const pending = sessions.get(phone);

    if (!pending) {
      return res.status(400).json({ ok: false, error: 'Sessão de login não encontrada. Solicite o código novamente.' });
    }

    const { client, apiId, apiHash } = pending;

    try {
      await client.start({
        phoneNumber: async () => phone,
        phoneCode: async () => code,
        password: async () => password || '',
        onError: (err) => { throw err; },
      });
    } catch (e) {
      if (phoneCodeHash || pending.phoneCodeHash) {
        const result = await client.signInUser(
          { apiId, apiHash },
          {
            phoneNumber: phone,
            phoneCode: async () => code,
            password: async () => password || '',
            onError: (err) => { throw err; },
          }
        );
        if (!result) throw e;
      } else {
        throw e;
      }
    }

    const sessionString = client.session.save();
    activeClient = client;
    activeSessionString = sessionString;
    sessions.delete(phone);

    const me = await client.getMe();

    res.json({
      ok: true,
      sessionString,
      user: {
        id: me.id?.toString(),
        firstName: me.firstName || '',
        username: me.username || '',
        phone: me.phone || phone,
      },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/user/dialogs', async (req, res) => {
  try {
    const { apiId, apiHash, sessionString } = req.body || {};
    const client = await ensureConnected(apiId, apiHash, sessionString);
    const dialogs = await client.getDialogs({ limit: 100 });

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
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/user/send', async (req, res) => {
  try {
    const { apiId, apiHash, sessionString, chatId, message } = req.body;
    if (!chatId || !message) {
      return res.status(400).json({ ok: false, error: 'Informe chatId e message.' });
    }

    const client = await ensureConnected(apiId, apiHash, sessionString);
    const sent = await client.sendMessage(chatId, { message });

    res.json({
      ok: true,
      messageId: sent.id,
      chatId: chatId.toString(),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor Userbot GramJS rodando na porta ${PORT}`);
});

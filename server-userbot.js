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
console.log(Servidor Userbot GramJS rodando na porta ${PORT});
});

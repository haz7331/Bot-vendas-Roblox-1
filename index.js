// =====================================================
//  BOT DE VENDAS – LOJA DO MAPA (ROBLOX) – Telegram
//  Itens mágicos • Diamantes • Troca por acessórios
//  Login com ID do Roblox • Pix pela SyncPay
// =====================================================

// ============ CONFIGURAÇÃO (edite aqui) ============
const CONFIG = {
  BOT_TOKEN: process.env.BOT_TOKEN || 'COLE_O_TOKEN_DO_BOTFATHER_AQUI',

  // Seu ID do Telegram (pegue no @userinfobot). Recebe o aviso de cada venda.
  ADMIN_ID: process.env.ADMIN_ID || '123456789',

  // SyncPay – deixe vazio para usar o MODO TESTE (botão "Simular pagamento")
  SYNCPAY_CLIENT_ID: process.env.SYNCPAY_CLIENT_ID || '',
  SYNCPAY_CLIENT_SECRET: process.env.SYNCPAY_CLIENT_SECRET || '',

  // Dados do pagador enviados à SyncPay no teste
  CLIENTE: { name: 'Cliente Teste', cpf: '00000000000', email: 'teste@exemplo.com', phone: '27999999999' },

  NOME_LOJA: 'Loja do Mapa',
  SUPORTE: '@seu_usuario',
};

// ============ PRODUTOS (edite aqui) ============
const ITENS = [
  { id: 'espada', emoji: '🔥', nome: 'Espada de Fogo',      preco: 4.90, desc: 'Ataques causam queimadura.' },
  { id: 'cajado', emoji: '❄️', nome: 'Cajado de Gelo',      preco: 6.90, desc: 'Congela inimigos por 3s.' },
  { id: 'pocao',  emoji: '⚡', nome: 'Poção de Velocidade', preco: 2.50, desc: 'Dobra a velocidade por 10 min.' },
  { id: 'asas',   emoji: '🪽', nome: 'Asas Celestiais',     preco: 9.90, desc: 'Permite planar pelo mapa.' },
  { id: 'amuleto',emoji: '🍀', nome: 'Amuleto da Sorte',    preco: 7.50, desc: '+25% de chance de drop raro.' },
];

const PACOTES = [
  { id: 'd100',  qtd: 100,  bonus: 0,   preco: 4.99 },
  { id: 'd300',  qtd: 300,  bonus: 30,  preco: 12.99 },
  { id: 'd700',  qtd: 700,  bonus: 100, preco: 27.99 },
  { id: 'd1500', qtd: 1500, bonus: 300, preco: 54.99 },
];

const ACESSORIOS = [
  { id: 'coroa',  emoji: '👑', nome: 'Coroa Dourada',   custo: 250 },
  { id: 'oculos', emoji: '🕶️', nome: 'Óculos Neon',     custo: 120 },
  { id: 'capa',   emoji: '🦇', nome: 'Capa Sombria',    custo: 400 },
  { id: 'aura',   emoji: '🌈', nome: 'Aura Arco-íris',  custo: 800 },
  { id: 'pet',    emoji: '🐉', nome: 'Pet Mini Dragão', custo: 1200 },
];
// =====================================================

const { Telegraf, Markup } = require('telegraf');
const QRCode = require('qrcode');
const fs = require('fs');
const crypto = require('crypto');

const bot = new Telegraf(CONFIG.BOT_TOKEN);
const MODO_TESTE = !CONFIG.SYNCPAY_CLIENT_ID || !CONFIG.SYNCPAY_CLIENT_SECRET;
const SYNC = 'https://api.syncpayments.com.br/api/partner/v1';
const b = Markup.button.callback;
const R$ = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// ---------------- banco (arquivo dados.json) ----------------
const ARQ = 'dados.json';
let db = { users: {}, pedidos: {} };
try { db = JSON.parse(fs.readFileSync(ARQ, 'utf8')); } catch (_) {}
const salvar = () => fs.writeFileSync(ARQ, JSON.stringify(db, null, 2));
const user = (id) => (db.users[id] ??= { id: String(id), roblox: null, diamantes: 0, etapa: null, itens: [] });

// ---------------- SyncPay ----------------
let token = null, tokenExp = 0;
async function syncToken() {
  if (token && Date.now() < tokenExp) return token;
  const r = await fetch(`${SYNC}/auth-token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: CONFIG.SYNCPAY_CLIENT_ID, client_secret: CONFIG.SYNCPAY_CLIENT_SECRET }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('SyncPay login: ' + JSON.stringify(j));
  token = j.access_token; tokenExp = Date.now() + 55 * 60 * 1000;
  return token;
}
async function gerarPix(valor, descricao) {
  if (MODO_TESTE) return { identifier: 'teste-' + crypto.randomUUID(), pix: 'PIX-DE-TESTE-NAO-PAGUE-' + Date.now() };
  const r = await fetch(`${SYNC}/cash-in`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await syncToken()}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ amount: Number(valor.toFixed(2)), description: descricao, client: CONFIG.CLIENTE }),
  });
  const j = await r.json();
  if (!j.pix_code) throw new Error('SyncPay cash-in: ' + JSON.stringify(j));
  return { identifier: j.identifier, pix: j.pix_code };
}
async function pixPago(identifier) {
  if (MODO_TESTE) return false;
  const r = await fetch(`${SYNC}/transaction/${identifier}`, { headers: { Authorization: `Bearer ${await syncToken()}`, Accept: 'application/json' } });
  const j = await r.json();
  return ['completed', 'paid', 'approved'].includes(String(j?.data?.status).toLowerCase());
}

// ---------------- Roblox ----------------
async function buscarRoblox(id) {
  const r = await fetch(`https://users.roblox.com/v1/users/${id}`);
  if (!r.ok) return null;
  const u = await r.json();
  let foto = null;
  try {
    const t = await (await fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${u.id}&size=150x150&format=Png`)).json();
    foto = t.data?.[0]?.imageUrl;
  } catch (_) {}
  return { id: String(u.id), nome: u.name, apelido: u.displayName, foto };
}

// ---------------- telas ----------------
async function tela(ctx, texto, botoes = []) {
  const extra = { parse_mode: 'HTML', ...Markup.inlineKeyboard(botoes) };
  if (ctx.callbackQuery) { try { return await ctx.editMessageText(texto, extra); } catch (_) {} }
  return ctx.reply(texto, extra);
}

function pedirLogin(ctx) {
  user(ctx.from.id).etapa = 'id'; salvar();
  return tela(ctx,
    `🎮 <b>Bem-vindo à ${esc(CONFIG.NOME_LOJA)}!</b>\n\n` +
    'Para comprar, entre com seu <b>ID do Roblox</b>.\n\n' +
    '📌 Abra seu perfil no Roblox. O ID é o número do link:\n<code>roblox.com/users/<b>123456789</b>/profile</code>\n\n✍️ Envie só o número:');
}

function menu(ctx) {
  const u = user(ctx.from.id);
  return tela(ctx,
    `🏪 <b>${esc(CONFIG.NOME_LOJA)}</b>\n\n👤 <b>${esc(u.roblox.apelido)}</b> (@${esc(u.roblox.nome)})\n🆔 ${u.roblox.id}\n💎 Diamantes: <b>${u.diamantes}</b>`,
    [
      [b('✨ Itens Mágicos', 'itens')],
      [b('💎 Comprar Diamantes', 'diamantes')],
      [b('🎁 Trocar Diamantes por Acessórios', 'acessorios')],
      [b('🎒 Meus Itens', 'meus'), b('👤 Trocar conta', 'login')],
      [Markup.button.url('💬 Suporte', `https://t.me/${CONFIG.SUPORTE.replace('@', '')}`)],
    ]);
}

// exige login antes de usar a loja
const logado = (fn) => async (ctx) => {
  if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
  const u = user(ctx.from.id);
  return u.roblox ? fn(ctx, u) : pedirLogin(ctx);
};

// ---------------- login ----------------
bot.start(logado(menu));
bot.command('menu', logado(menu));
bot.action('menu', logado(menu));
bot.action('login', (ctx) => { ctx.answerCbQuery(); return pedirLogin(ctx); });

bot.on('text', async (ctx, next) => {
  if (ctx.message.text.startsWith('/')) return next();
  const u = user(ctx.from.id);
  if (u.etapa !== 'id') return u.roblox ? menu(ctx) : pedirLogin(ctx);
  const id = ctx.message.text.replace(/\D/g, '');
  if (!id) return ctx.reply('❗ Envie só os números do ID. Ex: 123456789');

  const j = await buscarRoblox(id).catch(() => null);
  if (!j) return ctx.reply('❌ Não achei esse ID no Roblox. Confira e envie de novo:');

  u.temp = j; salvar();
  const txt = `É você?\n\n👤 <b>${esc(j.apelido)}</b> (@${esc(j.nome)})\n🆔 <code>${j.id}</code>`;
  const kb = Markup.inlineKeyboard([[b('✅ Sim, sou eu', 'confirmar')], [b('↩️ Digitar outro', 'login')]]);
  if (j.foto) return ctx.replyWithPhoto(j.foto, { caption: txt, parse_mode: 'HTML', ...kb }).catch(() => ctx.reply(txt, { parse_mode: 'HTML', ...kb }));
  return ctx.reply(txt, { parse_mode: 'HTML', ...kb });
});

bot.action('confirmar', async (ctx) => {
  const u = user(ctx.from.id);
  if (!u.temp) return ctx.answerCbQuery('Envie o ID de novo.');
  u.roblox = u.temp; u.temp = null; u.etapa = null; salvar();
  await ctx.answerCbQuery('Conta vinculada ✅');
  await ctx.deleteMessage().catch(() => {});
  return menu(ctx);
});

// ---------------- itens mágicos ----------------
bot.action('itens', logado((ctx) => tela(ctx,
  '✨ <b>Itens Mágicos</b>\n\n' + ITENS.map((i) => `${i.emoji} <b>${i.nome}</b> — ${R$(i.preco)}\n<i>${i.desc}</i>`).join('\n\n'),
  [...ITENS.map((i) => [b(`${i.emoji} ${i.nome} • ${R$(i.preco)}`, `item_${i.id}`)]), [b('⬅️ Voltar', 'menu')]])));

bot.action(/^item_(.+)$/, logado((ctx, u) => {
  const i = ITENS.find((x) => x.id === ctx.match[1]);
  return cobrar(ctx, u, { tipo: 'item', ref: i.id, valor: i.preco, titulo: `${i.emoji} ${i.nome}` });
}));

// ---------------- diamantes ----------------
bot.action('diamantes', logado((ctx, u) => tela(ctx,
  `💎 <b>Comprar Diamantes</b>\nSeu saldo: <b>${u.diamantes}</b> 💎\n\nTroque diamantes por acessórios exclusivos!`,
  [...PACOTES.map((p) => [b(`💎 ${p.qtd}${p.bonus ? ` +${p.bonus} bônus` : ''} • ${R$(p.preco)}`, `pac_${p.id}`)]), [b('⬅️ Voltar', 'menu')]])));

bot.action(/^pac_(.+)$/, logado((ctx, u) => {
  const p = PACOTES.find((x) => x.id === ctx.match[1]);
  return cobrar(ctx, u, { tipo: 'diamantes', ref: p.id, valor: p.preco, titulo: `💎 ${p.qtd + p.bonus} Diamantes` });
}));

// ---------------- troca por acessórios ----------------
bot.action('acessorios', logado((ctx, u) => tela(ctx,
  `🎁 <b>Trocar Diamantes</b>\nSeu saldo: <b>${u.diamantes}</b> 💎`,
  [...ACESSORIOS.map((a) => [b(`${a.emoji} ${a.nome} • ${a.custo} 💎${u.diamantes < a.custo ? ' 🔒' : ''}`, `ace_${a.id}`)]),
    [b('💎 Comprar diamantes', 'diamantes')], [b('⬅️ Voltar', 'menu')]])));

bot.action(/^ace_(.+)$/, logado((ctx, u) => {
  const a = ACESSORIOS.find((x) => x.id === ctx.match[1]);
  if (u.diamantes < a.custo) return tela(ctx, `${a.emoji} <b>${a.nome}</b>\n\nFaltam <b>${a.custo - u.diamantes} 💎</b>.`, [[b('💎 Comprar diamantes', 'diamantes')], [b('⬅️ Voltar', 'acessorios')]]);
  return tela(ctx, `${a.emoji} <b>${a.nome}</b>\n\nTrocar <b>${a.custo} 💎</b>?\nSaldo depois: <b>${u.diamantes - a.custo} 💎</b>`, [[b('✅ Confirmar troca', `troca_${a.id}`)], [b('⬅️ Voltar', 'acessorios')]]);
}));

bot.action(/^troca_(.+)$/, logado(async (ctx, u) => {
  const a = ACESSORIOS.find((x) => x.id === ctx.match[1]);
  if (u.diamantes < a.custo) return tela(ctx, '❌ Diamantes insuficientes.', [[b('⬅️ Voltar', 'acessorios')]]);
  u.diamantes -= a.custo;
  const ent = { id: crypto.randomUUID().slice(0, 8), nome: `${a.emoji} ${a.nome}`, entregue: false };
  u.itens.push(ent); salvar();
  avisarAdmin(u, ent, `troca por ${a.custo} 💎`);
  return tela(ctx, `🎉 <b>Troca feita!</b>\n\n${ent.nome} será entregue no seu personagem em breve.\n💎 Saldo: <b>${u.diamantes}</b>`, [[b('🏠 Menu', 'menu')]]);
}));

// ---------------- meus itens ----------------
bot.action('meus', logado((ctx, u) => tela(ctx,
  `🎒 <b>Meus Itens</b>\n💎 Diamantes: <b>${u.diamantes}</b>\n\n` +
  (u.itens.length ? u.itens.slice(-15).map((i) => `${i.entregue ? '✅' : '⏳'} ${i.nome}`).join('\n') : '<i>Nenhum item ainda.</i>') +
  '\n\n✅ entregue  ⏳ aguardando entrega',
  [[b('⬅️ Voltar', 'menu')]])));

// ---------------- pagamento ----------------
async function cobrar(ctx, u, { tipo, ref, valor, titulo }) {
  let pix;
  try { pix = await gerarPix(valor, `${titulo} - Roblox ${u.roblox.id}`); } catch (e) {
    console.error(e.message);
    return tela(ctx, '⚠️ Não consegui gerar o Pix. Tente de novo.', [[b('🏠 Menu', 'menu')]]);
  }
  const id = crypto.randomUUID().slice(0, 12);
  db.pedidos[id] = { id, user: u.id, tipo, ref, valor, titulo, identifier: pix.identifier, status: 'pendente', criado: Date.now() };
  salvar();

  const botoes = [[b('✅ Já paguei', `ver_${id}`)], [b('❌ Cancelar', `cancel_${id}`)]];
  if (MODO_TESTE) botoes.unshift([b('🧪 Simular pagamento (teste)', `sim_${id}`)]);

  await ctx.deleteMessage().catch(() => {});
  return ctx.replyWithPhoto({ source: await QRCode.toBuffer(pix.pix, { width: 400 }) }, {
    parse_mode: 'HTML',
    caption: `🧾 <b>${titulo}</b>\n💰 <b>${R$(valor)}</b>\n🎮 Jogador: <b>${esc(u.roblox.nome)}</b>\n\n` +
      `Pix Copia e Cola (toque para copiar):\n<code>${esc(pix.pix)}</code>\n\n⏱️ Válido por 30 minutos.` +
      (MODO_TESTE ? '\n\n🧪 <i>MODO TESTE – nada é cobrado.</i>' : ''),
    ...Markup.inlineKeyboard(botoes),
  });
}

async function liberar(id) {
  const p = db.pedidos[id];
  if (!p || p.status !== 'pendente') return;
  p.status = 'pago';
  const u = user(p.user);
  let msg;
  if (p.tipo === 'diamantes') {
    const pac = PACOTES.find((x) => x.id === p.ref);
    u.diamantes += pac.qtd + pac.bonus;
    msg = `✅ <b>Pagamento confirmado!</b>\n\n💎 +${pac.qtd + pac.bonus} diamantes.\nSaldo: <b>${u.diamantes}</b>\n\nTroque por acessórios no menu 🎁`;
    avisarAdmin(u, null, `comprou ${p.titulo} por ${R$(p.valor)}`);
  } else {
    const ent = { id: crypto.randomUUID().slice(0, 8), nome: p.titulo, entregue: false };
    u.itens.push(ent);
    msg = `✅ <b>Pagamento confirmado!</b>\n\n${p.titulo} será entregue no seu personagem em breve.`;
    avisarAdmin(u, ent, `Pix ${R$(p.valor)}`);
  }
  salvar();
  bot.telegram.sendMessage(u.id, msg, { parse_mode: 'HTML', ...Markup.inlineKeyboard([[b('🏠 Menu', 'menu')]]) }).catch(() => {});
}

bot.action(/^ver_(.+)$/, async (ctx) => {
  const p = db.pedidos[ctx.match[1]];
  if (!p || p.status !== 'pendente') return ctx.answerCbQuery('Pedido não está mais aberto.');
  if (await pixPago(p.identifier).catch(() => false)) { await liberar(p.id); await ctx.deleteMessage().catch(() => {}); return ctx.answerCbQuery('Pago ✅'); }
  return ctx.answerCbQuery('Ainda não recebemos. Aguarde uns segundos ⏳', { show_alert: true });
});

bot.action(/^sim_(.+)$/, async (ctx) => {
  if (!MODO_TESTE) return ctx.answerCbQuery();
  await ctx.answerCbQuery('Pagamento simulado ✅');
  await ctx.deleteMessage().catch(() => {});
  return liberar(ctx.match[1]);
});

bot.action(/^cancel_(.+)$/, async (ctx) => {
  const p = db.pedidos[ctx.match[1]];
  if (p && p.status === 'pendente') { p.status = 'cancelado'; salvar(); }
  await ctx.answerCbQuery('Cancelado');
  await ctx.deleteMessage().catch(() => {});
  return menu(ctx);
});

// confere os Pix sozinho a cada 15 segundos
setInterval(async () => {
  for (const p of Object.values(db.pedidos)) {
    if (p.status !== 'pendente') continue;
    if (Date.now() - p.criado > 35 * 60 * 1000) { p.status = 'expirado'; salvar(); continue; }
    if (await pixPago(p.identifier).catch(() => false)) await liberar(p.id);
  }
}, 15000);

// ---------------- admin (vendedor) ----------------
function avisarAdmin(u, ent, info) {
  const txt = `🛒 <b>Nova venda!</b>\n\n📦 ${ent ? ent.nome : info}\n${ent ? `💳 ${info}\n` : ''}👤 Roblox: <b>${esc(u.roblox.nome)}</b>\n🆔 ID: <code>${u.roblox.id}</code>\n📱 Telegram: <code>${u.id}</code>`;
  const kb = ent ? Markup.inlineKeyboard([[b('✅ Marcar como entregue', `entregue_${u.id}_${ent.id}`)]]) : {};
  bot.telegram.sendMessage(CONFIG.ADMIN_ID, txt, { parse_mode: 'HTML', ...kb }).catch(() => {});
}

bot.action(/^entregue_(\d+)_(.+)$/, async (ctx) => {
  if (String(ctx.from.id) !== String(CONFIG.ADMIN_ID)) return ctx.answerCbQuery();
  const u = user(ctx.match[1]);
  const ent = u.itens.find((i) => i.id === ctx.match[2]);
  if (!ent || ent.entregue) return ctx.answerCbQuery('Já entregue.');
  ent.entregue = true; salvar();
  await ctx.editMessageReplyMarkup(undefined).catch(() => {});
  await ctx.answerCbQuery('Marcado ✅');
  bot.telegram.sendMessage(u.id, `🎮 <b>${ent.nome}</b> foi entregue no seu personagem! Entre no mapa para usar.`, { parse_mode: 'HTML' }).catch(() => {});
});

bot.command('admin', (ctx) => {
  if (String(ctx.from.id) !== String(CONFIG.ADMIN_ID)) return;
  const pagos = Object.values(db.pedidos).filter((p) => p.status === 'pago');
  return ctx.reply(`📊 Modo: ${MODO_TESTE ? 'TESTE' : 'REAL'}\nVendas: ${pagos.length}\nTotal: ${R$(pagos.reduce((s, p) => s + p.valor, 0))}\nClientes: ${Object.keys(db.users).length}`);
});

bot.catch((e) => console.error(e));
bot.launch();
console.log(`Bot online ✅ (${MODO_TESTE ? 'MODO TESTE' : 'SyncPay REAL'})`);
process.once('SIGINT', () => bot.stop());
process.once('SIGTERM', () => bot.stop());

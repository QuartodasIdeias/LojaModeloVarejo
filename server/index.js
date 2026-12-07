import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './db.js';
import {
  createRateLimiter,
  generateSessionToken,
  hashPassword,
  hashToken,
  sanitizeText,
  securityHeaders,
  timingSafeSecretMatch,
  validateStrongPassword,
  verifyPassword
} from './security.js';
import {
  appendMessage,
  buildSignedProductLink,
  getOrCreateSiteContact,
  listMessages,
  resolveCrossChannelToken,
  upsertSocialContact
} from './contacts.js';
import { calculateShippingDemo, createDemoOrder } from './orders.js';
import { buildFinanceCsv, getFinanceDashboard, registerInventoryMovement } from './finance.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.join(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const MEDIA_DIR = path.join(ROOT_DIR, 'public', 'media');

const PORT = Number(process.env.PORT || 3090);
const SITE_URL = process.env.SITE_URL || `http://localhost:${PORT}`;
const LINK_SIGNING_SECRET = process.env.LINK_SIGNING_SECRET || 'dev_link_secret_lojamodelo';
const N8N_WEBHOOK_SECRET = process.env.N8N_WEBHOOK_SECRET || 'dev_n8n_secret_lojamodelo';
const INSTAGRAM_HANDLE = process.env.INSTAGRAM_HANDLE || 'lojamodelooqdi';

export function createApp(customDbPath) {
  const db = getDb(customDbPath);
  const app = express();

  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  app.use('/media', express.static(MEDIA_DIR, { maxAge: '7d' }));

  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });
  const chatLimiter = createRateLimiter({ windowMs: 60_000, max: 40 });

  // ===== Middleware de Autenticação =====
  function getAuthUser(req) {
    const rawToken = req.cookies?.lm_session;
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const session = db.prepare(`
      SELECT s.user_id, s.expires_at, u.id, u.name, u.email, u.role, u.active
      FROM user_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `).get(tokenHash);
    if (!session || !session.active || Date.now() > session.expires_at) {
      return null;
    }
    return session;
  }

  function requireAdmin(req, res, next) {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'admin' && user.role !== 'operador')) {
      return res.status(401).json({ error: 'Acesso restrito ao administrador.' });
    }
    req.user = user;
    next();
  }

  function requireN8nSecret(req, res, next) {
    const provided = req.headers['x-n8n-secret'] || req.headers['x-internal-key'] || '';
    if (!timingSafeSecretMatch(provided, N8N_WEBHOOK_SECRET)) {
      return res.status(401).json({ error: 'Segredo n8n inválido.' });
    }
    next();
  }

  // ===== Auth Routes =====
  app.get('/api/auth/me', (req, res) => {
    const user = getAuthUser(req);
    res.json({ user: user ? { id: user.id, name: user.name, email: user.email, role: user.role } : null });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password = String(req.body?.password || '');
    const user = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(email);
    if (!user || !verifyPassword(password, user.password_hash, user.password_salt)) {
      return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    }
    const { raw, hash } = generateSessionToken();
    const now = Date.now();
    const expiresAt = now + 7 * 24 * 3600_000;
    db.prepare('INSERT INTO user_sessions (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(user.id, hash, expiresAt, now);

    res.cookie('lm_session', raw, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
      maxAge: 7 * 24 * 3600_000
    });
    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  });

  app.post('/api/auth/logout', (req, res) => {
    const rawToken = req.cookies?.lm_session;
    if (rawToken) {
      db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(hashToken(rawToken));
    }
    res.clearCookie('lm_session');
    res.json({ ok: true });
  });

  // ===== Public Storefront APIs =====
  app.get('/api/public/bootstrap', (_req, res) => {
    const settingsRows = db.prepare('SELECT key, value FROM store_settings').all();
    const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));

    const categories = db.prepare(`
      SELECT c.slug, c.name, c.description, COUNT(p.id) AS product_count
      FROM categories c
      LEFT JOIN products p ON p.category_slug = c.slug AND p.active = 1
      GROUP BY c.id
      HAVING product_count > 0
      ORDER BY c.sort_order ASC, c.name ASC
    `).all();

    const featured = db.prepare(`
      SELECT p.id, p.slug, p.sku, p.name, p.brand, p.category_slug, p.short_description, p.original_price_cents, p.price_cents, p.stock, p.featured,
        (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS image_url,
        (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1 OFFSET 1) AS hover_image_url
      FROM products p
      WHERE p.active = 1
      ORDER BY p.featured DESC, p.original_price_cents DESC, p.id ASC
      LIMIT 8
    `).all();

    const totalProducts = db.prepare('SELECT COUNT(*) AS total FROM products WHERE active = 1').get().total;
    res.json({ settings, categories, featured, totalProducts });
  });

  app.get('/api/products', (req, res) => {
    const q = sanitizeText(req.query.q || '', 120).toLowerCase();
    const category = sanitizeText(req.query.category || '', 80);
    const sort = sanitizeText(req.query.sort || 'featured', 30);

    const conditions = ['p.active = 1'];
    const params = [];

    if (category && category !== 'todos') {
      conditions.push('p.category_slug = ?');
      params.push(category);
    }
    if (q) {
      conditions.push('(LOWER(p.name) LIKE ? OR LOWER(p.brand) LIKE ? OR LOWER(p.sku) LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    let orderBy = 'p.featured DESC, p.id ASC';
    if (sort === 'price_asc') orderBy = 'p.price_cents ASC';
    else if (sort === 'price_desc') orderBy = 'p.price_cents DESC';
    else if (sort === 'newest') orderBy = 'p.id DESC';

    const products = db.prepare(`
      SELECT p.id, p.slug, p.sku, p.name, p.brand, p.category_slug, p.short_description,
        p.original_price_cents, p.price_cents, p.stock, p.featured,
        (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS image_url,
        (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1 OFFSET 1) AS hover_image_url
      FROM products p
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${orderBy}
    `).all(...params);

    res.json({ products });
  });

  app.get('/api/products/:slug', (req, res) => {
    const slug = sanitizeText(req.params.slug, 180);
    const product = db.prepare(`
      SELECT p.*, c.name AS category_name
      FROM products p
      LEFT JOIN categories c ON c.slug = p.category_slug
      WHERE p.slug = ? AND p.active = 1
    `).get(slug);

    if (!product) {
      return res.status(404).json({ error: 'Produto não encontrado.' });
    }

    const images = db.prepare(`
      SELECT id, url, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order ASC
    `).all(product.id);

    const related = db.prepare(`
      SELECT p.id, p.slug, p.name, p.brand, p.original_price_cents, p.price_cents,
        (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS image_url
      FROM products p
      WHERE p.active = 1 AND p.category_slug = ? AND p.id != ?
      ORDER BY p.featured DESC, p.id ASC
      LIMIT 4
    `).all(product.category_slug, product.id);

    res.json({ product, images, related });
  });

  // ===== Shipping, Coupons & Demo Checkout =====
  app.post('/api/shipping/quote', (req, res) => {
    try {
      const subtotalCents = Number(req.body?.subtotalCents || 0);
      const freeRow = db.prepare("SELECT value FROM store_settings WHERE key = 'free_shipping_min_cents'").get();
      const quotes = calculateShippingDemo(req.body?.cep, subtotalCents, Number(freeRow?.value || 29900));
      res.json({ quotes });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/coupons/validate', (req, res) => {
    const code = sanitizeText(req.body?.code, 40).toUpperCase();
    const subtotalCents = Number(req.body?.subtotalCents || 0);
    const coupon = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(code);
    if (!coupon) {
      return res.status(404).json({ error: 'Cupom inválido ou expirado. Experimente MODELO10.' });
    }
    if (subtotalCents < coupon.min_order_cents) {
      return res.status(400).json({
        error: `Cupom válido para compras acima de R$ ${(coupon.min_order_cents / 100).toFixed(2).replace('.', ',')}.`
      });
    }
    const discountCents = coupon.discount_type === 'percent'
      ? Math.round((subtotalCents * coupon.discount_value) / 100)
      : Math.min(subtotalCents, coupon.discount_value);
    res.json({ valid: true, code: coupon.code, discountCents });
  });

  app.post('/api/orders/demo', async (req, res) => {
    try {
      const siteSid = req.cookies?.lm_site_sid;
      let unifiedContactId = null;
      if (siteSid) {
        const contact = db.prepare('SELECT id FROM unified_contacts WHERE site_session_id = ?').get(siteSid);
        if (contact) unifiedContactId = contact.id;
      }

      const baseOrigin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}` || SITE_URL;
      const order = await createDemoOrder(db, { ...req.body, unifiedContactId }, baseOrigin);

      if (unifiedContactId) {
        appendMessage(db, {
          contactId: unifiedContactId,
          channel: 'site',
          direction: 'system',
          senderName: 'Sistema',
          body: `Pedido demonstrativo ${order.order_code} criado (${order.payment_method}) no valor de R$ ${(order.total_cents / 100).toFixed(2).replace('.', ',')}.`
        });
      }

      if (process.env.N8N_EVENT_WEBHOOK_URL) {
        fetch(process.env.N8N_EVENT_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-n8n-secret': N8N_WEBHOOK_SECRET },
          body: JSON.stringify({ event: 'demo_order_created', order })
        }).catch(() => {});
      }

      res.status(201).json({ order });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/orders/demo/:orderCode', (req, res) => {
    const code = sanitizeText(req.params.orderCode, 30).toUpperCase();
    const order = db.prepare('SELECT * FROM orders WHERE order_code = ?').get(code);
    if (!order) return res.status(404).json({ error: 'Pedido demonstrativo não encontrado.' });
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    res.json({ order, items });
  });

  // ===== Unified Chat (Site + Instagram/Facebook) =====
  app.get('/api/chat/session', (req, res) => {
    let sid = req.cookies?.lm_site_sid;
    if (!sid) {
      sid = crypto.randomBytes(16).toString('hex');
      res.cookie('lm_site_sid', sid, {
        httpOnly: true,
        sameSite: 'lax',
        secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
        maxAge: 30 * 24 * 3600_000
      });
    }

    const crossToken = sanitizeText(req.query.c || '', 500);
    let contact = null;
    let linkedFromSocial = false;

    if (crossToken) {
      contact = resolveCrossChannelToken(db, crossToken, sid, LINK_SIGNING_SECRET);
      if (contact) linkedFromSocial = true;
    }
    if (!contact) {
      contact = getOrCreateSiteContact(db, sid);
    }

    const messages = listMessages(db, contact.id, 60);
    if (messages.length === 0) {
      const welcome = appendMessage(db, {
        contactId: contact.id,
        channel: 'site',
        direction: 'out',
        senderName: 'Maria (IA)',
        body: `Oi! Eu sou a Maria, assistente da Loja Modelo. Posso tirar dúvidas sobre os produtos ou continuar uma conversa que começou no nosso Instagram (@${INSTAGRAM_HANDLE}). Como posso ajudar?`
      });
      if (welcome) messages.push(welcome);
    }

    const igRefLink = `https://ig.me/m/${INSTAGRAM_HANDLE}?ref=${encodeURIComponent(contact.contact_code)}`;
    res.json({ contact, messages, linkedFromSocial, igRefLink });
  });

  app.post('/api/chat/send', chatLimiter, async (req, res) => {
    let sid = req.cookies?.lm_site_sid;
    if (!sid) {
      sid = crypto.randomBytes(16).toString('hex');
      res.cookie('lm_site_sid', sid, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 3600_000 });
    }
    const contact = getOrCreateSiteContact(db, sid);
    const body = sanitizeText(req.body?.message, 1500);
    if (!body) return res.status(400).json({ error: 'Mensagem vazia.' });

    const userMsg = appendMessage(db, {
      contactId: contact.id,
      channel: 'site',
      direction: 'in',
      senderName: contact.display_name,
      body
    });

    if (contact.bot_paused) {
      return res.json({ userMsg, botMsg: null, paused: true });
    }

    const history = listMessages(db, contact.id, 20);
    let replyText = '';

    if (process.env.N8N_CHAT_WEBHOOK_URL) {
      try {
        const resp = await fetch(process.env.N8N_CHAT_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-n8n-secret': N8N_WEBHOOK_SECRET },
          body: JSON.stringify({
            channel: 'site',
            contact,
            message: body,
            history: history.map((m) => ({ role: m.direction === 'in' ? 'user' : 'assistant', channel: m.channel, content: m.body }))
          }),
          signal: AbortSignal.timeout(12000)
        });
        if (resp.ok) {
          const data = await resp.json();
          replyText = sanitizeText(data?.reply || data?.text || '', 2000);
        }
      } catch {
        // Fallback local se o webhook n8n não estiver ligado
      }
    }

    if (!replyText) {
      replyText = buildLocalAssistantReply(db, body, contact);
    }

    const botMsg = appendMessage(db, {
      contactId: contact.id,
      channel: 'site',
      direction: 'out',
      senderName: 'Maria (IA)',
      body: replyText
    });

    res.json({ userMsg, botMsg, contact });
  });

  app.post('/api/chat/link-contact', (req, res) => {
    const sid = req.cookies?.lm_site_sid;
    if (!sid) return res.status(400).json({ error: 'Sessão de chat não iniciada.' });
    const contact = getOrCreateSiteContact(db, sid);
    const name = sanitizeText(req.body?.name, 80);
    const email = sanitizeText(req.body?.email, 120);
    const phone = sanitizeText(req.body?.phone, 40);
    db.prepare(`
      UPDATE unified_contacts
      SET display_name = COALESCE(NULLIF(?, ''), display_name),
          email = COALESCE(NULLIF(?, ''), email),
          phone = COALESCE(NULLIF(?, ''), phone),
          last_seen_at = ?
      WHERE id = ?
    `).run(name, email, phone, Date.now(), contact.id);
    res.json({ contact: db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(contact.id) });
  });

  // ===== n8n / Socialbot Integrations =====
  app.get('/feed/produtos.json', (_req, res) => {
    const products = db.prepare(`
      SELECT p.id, p.slug, p.sku, p.name, p.brand, p.category_slug, c.name AS category_name,
        p.short_description, p.original_price_cents, p.price_cents, p.stock, p.active, p.updated_at,
        (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS image_url
      FROM products p
      LEFT JOIN categories c ON c.slug = p.category_slug
      WHERE p.active = 1
      ORDER BY p.id ASC
    `).all();
    res.json({
      store: 'Loja Modelo',
      demo_mode: true,
      generated_at: new Date().toISOString(),
      total: products.length,
      items: products.map((p) => ({
        ...p,
        price_brl: (p.price_cents / 100).toFixed(2),
        url: `${SITE_URL}/produto/${p.slug}`,
        full_image_url: p.image_url?.startsWith('http') ? p.image_url : `${SITE_URL}${p.image_url || ''}`
      }))
    });
  });

  app.get('/sitemap.xml', (req, res) => {
    const base = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    const products = db.prepare('SELECT slug, updated_at FROM products WHERE active = 1').all();
    const cats = db.prepare('SELECT slug FROM categories').all();
    const urls = [
      `<url><loc>${base}/</loc></url>`,
      ...cats.map((c) => `<url><loc>${base}/categoria/${c.slug}</loc></url>`),
      ...products.map((p) => `<url><loc>${base}/produto/${p.slug}</loc><lastmod>${new Date(p.updated_at).toISOString().slice(0, 10)}</lastmod></url>`)
    ];
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`);
  });

  app.post('/api/integrations/n8n/social-message', requireN8nSecret, (req, res) => {
    const { channel = 'instagram', externalId, username, displayName, refCode, direction = 'in', body, productSlug } = req.body || {};
    if (!externalId && !refCode) {
      return res.status(400).json({ error: 'externalId ou refCode é obrigatório.' });
    }
    const contact = upsertSocialContact(db, { channel, externalId, username, displayName, refCode });
    let savedMsg = null;
    if (body) {
      savedMsg = appendMessage(db, {
        contactId: contact.id,
        channel,
        direction: direction === 'out' ? 'out' : 'in',
        senderName: direction === 'out' ? 'Maria (IA)' : (displayName || username || 'Cliente'),
        body
      });
    }
    const recentMessages = listMessages(db, contact.id, 20);
    const signedProductLink = productSlug
      ? buildSignedProductLink(contact, productSlug, SITE_URL, LINK_SIGNING_SECRET)
      : null;

    res.json({ contact, savedMsg, recentMessages, signedProductLink });
  });

  app.get('/api/integrations/n8n/contact-history', requireN8nSecret, (req, res) => {
    const igUserId = sanitizeText(req.query.igUserId || '', 120);
    const contactCode = sanitizeText(req.query.contactCode || '', 40).toUpperCase();
    const contact = igUserId
      ? db.prepare('SELECT * FROM unified_contacts WHERE ig_user_id = ?').get(igUserId)
      : db.prepare('SELECT * FROM unified_contacts WHERE contact_code = ?').get(contactCode);
    if (!contact) return res.status(404).json({ error: 'Contato não encontrado.' });
    const messages = listMessages(db, contact.id, 20);
    res.json({ contact, messages });
  });

  app.get('/api/integrations/n8n/sales-by-category', requireN8nSecret, (_req, res) => {
    const rows = db.prepare(`
      SELECT p.category_slug, SUM(oi.quantity) AS total_qty, SUM(oi.unit_price_cents * oi.quantity) AS total_cents
      FROM order_items oi
      JOIN products p ON p.id = oi.product_id
      GROUP BY p.category_slug
      ORDER BY total_qty DESC
    `).all();
    res.json({ categories: rows });
  });

  // ===== Admin APIs =====
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const totalProducts = db.prepare('SELECT COUNT(*) AS c FROM products WHERE active = 1').get().c;
    const totalOrders = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
    const totalContacts = db.prepare('SELECT COUNT(*) AS c FROM unified_contacts').get().c;
    const linkedContacts = db.prepare("SELECT COUNT(*) AS c FROM unified_contacts WHERE ig_user_id != '' AND site_session_id != ''").get().c;
    const simulatedRevenueCents = db.prepare('SELECT COALESCE(SUM(total_cents), 0) AS s FROM orders').get().s;
    const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 60').all();
    const getOrderItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
    for (const o of orders) {
      o.items = getOrderItems.all(o.id);
    }
    const products = db.prepare(`
      SELECT p.*, (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS image_url
      FROM products p ORDER BY p.id DESC
    `).all();
    const categories = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, name ASC').all();
    const coupons = db.prepare('SELECT * FROM coupons ORDER BY id DESC').all();
    const settingsRows = db.prepare('SELECT key, value FROM store_settings').all();
    const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
    const users = db.prepare('SELECT id, name, email, phone, role, active, created_at FROM users ORDER BY id ASC').all();

    res.json({
      metrics: { totalProducts, totalOrders, totalContacts, linkedContacts, simulatedRevenueCents },
      orders,
      products,
      categories,
      coupons,
      settings,
      users
    });
  });

  app.post('/api/admin/products', requireAdmin, (req, res) => {
    const name = sanitizeText(req.body?.name, 180);
    if (!name) return res.status(400).json({ error: 'Nome do produto é obrigatório.' });

    const baseSlug = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `produto-${Date.now()}`;
    const existingSlug = db.prepare('SELECT id FROM products WHERE slug = ?').get(baseSlug);
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const sku = sanitizeText(req.body?.sku || `SKU-${Date.now().toString().slice(-5)}`, 60);
    const brand = sanitizeText(req.body?.brand || 'Loja Modelo', 80);
    const categorySlug = sanitizeText(req.body?.category_slug || 'geral', 80);
    const shortDesc = sanitizeText(req.body?.short_description || name, 300);
    const descHtml = String(req.body?.description_html || `<p>${shortDesc}</p>`).slice(0, 20000);
    const priceCents = Math.max(0, Number.parseInt(req.body?.price_cents, 10) || 0);
    const origCents = Math.max(0, Number.parseInt(req.body?.original_price_cents, 10) || 0);
    const costCents = Math.max(0, Number.parseInt(req.body?.cost_cents, 10) || 0);
    const stock = Math.max(0, Number.parseInt(req.body?.stock, 10) || 0);
    const featured = req.body?.featured ? 1 : 0;
    const now = Date.now();

    db.prepare(`INSERT OR IGNORE INTO categories (slug, name, description, sort_order) VALUES (?, ?, '', 5)`)
      .run(categorySlug, categorySlug.charAt(0).toUpperCase() + categorySlug.slice(1));

    const info = db.prepare(`
      INSERT INTO products (
        slug, sku, name, brand, category_slug, short_description, description_html,
        original_price_cents, price_cents, cost_cents, stock, active, featured, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `).run(slug, sku, name, brand, categorySlug, shortDesc, descHtml, origCents, priceCents, costCents, stock, featured, now, now);

    const pid = Number(info.lastInsertRowid);
    const imageUrls = Array.isArray(req.body?.images)
      ? req.body.images.map((u) => sanitizeText(u, 500)).filter(Boolean)
      : (req.body?.image_url ? [sanitizeText(req.body.image_url, 500)] : ['/media/brand/logo-icon.jpg']);

    const insImg = db.prepare('INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, ?)');
    imageUrls.forEach((url, idx) => insImg.run(pid, url, idx));

    if (stock > 0) {
      db.prepare(`
        INSERT INTO inventory_movements (product_id, type, quantity, unit_cost_cents, reason, user_name, created_at)
        VALUES (?, 'entrada', ?, ?, 'Estoque inicial no cadastro', ?, ?)
      `).run(pid, stock, costCents, req.user.name, now);
    }

    res.status(201).json({ product: db.prepare('SELECT * FROM products WHERE id = ?').get(pid) });
  });

  app.patch('/api/admin/products/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado.' });
    const name = sanitizeText(req.body?.name ?? prod.name, 180);
    const sku = sanitizeText(req.body?.sku ?? prod.sku, 60);
    const brand = sanitizeText(req.body?.brand ?? prod.brand, 80);
    const categorySlug = sanitizeText(req.body?.category_slug ?? prod.category_slug, 80);
    const shortDesc = sanitizeText(req.body?.short_description ?? prod.short_description, 300);
    const priceCents = Number.isFinite(Number(req.body?.price_cents)) ? Number(req.body.price_cents) : prod.price_cents;
    const origCents = Number.isFinite(Number(req.body?.original_price_cents)) ? Number(req.body.original_price_cents) : prod.original_price_cents;
    const costCents = Number.isFinite(Number(req.body?.cost_cents)) ? Number(req.body.cost_cents) : prod.cost_cents;
    const stock = Number.isFinite(Number(req.body?.stock)) ? Number(req.body.stock) : prod.stock;
    const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : prod.active;
    const featured = req.body?.featured !== undefined ? (req.body.featured ? 1 : 0) : prod.featured;

    db.prepare(`
      UPDATE products
      SET name = ?, sku = ?, brand = ?, category_slug = ?, short_description = ?,
          original_price_cents = ?, price_cents = ?, cost_cents = ?, stock = ?,
          active = ?, featured = ?, updated_at = ?
      WHERE id = ?
    `).run(name, sku, brand, categorySlug, shortDesc, origCents, priceCents, costCents, stock, active, featured, Date.now(), id);

    if (req.body?.image_url) {
      const imgUrl = sanitizeText(req.body.image_url, 500);
      const firstImg = db.prepare('SELECT id FROM product_images WHERE product_id = ? ORDER BY sort_order ASC LIMIT 1').get(id);
      if (firstImg) {
        db.prepare('UPDATE product_images SET url = ? WHERE id = ?').run(imgUrl, firstImg.id);
      } else {
        db.prepare('INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, 0)').run(id, imgUrl);
      }
    }

    res.json({ product: db.prepare('SELECT * FROM products WHERE id = ?').get(id) });
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const name = sanitizeText(req.body?.name, 80);
    if (!name) return res.status(400).json({ error: 'Nome da categoria é obrigatório.' });
    const slug = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    db.prepare(`
      INSERT INTO categories (slug, name, description, sort_order)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET name = excluded.name
    `).run(slug, name, sanitizeText(req.body?.description || '', 200), Number(req.body?.sort_order || 5));
    res.status(201).json({ categories: db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, name ASC').all() });
  });

  // Estoque & Contabilidade (Financeiro / DRE)
  app.get('/api/admin/finance/dashboard', requireAdmin, (_req, res) => {
    res.json(getFinanceDashboard(db));
  });

  app.get('/api/admin/finance/export.csv', requireAdmin, (_req, res) => {
    const csv = buildFinanceCsv(db);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="contabilidade-lojamodelo.csv"');
    res.send(csv);
  });

  app.post('/api/admin/finance/inventory-move', requireAdmin, (req, res) => {
    try {
      const result = registerInventoryMovement(db, {
        productId: req.body?.productId,
        type: req.body?.type,
        quantity: req.body?.quantity,
        unitCostCents: req.body?.unitCostCents || 0,
        reason: req.body?.reason || '',
        userName: req.user.name
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/admin/finance/transactions', requireAdmin, (req, res) => {
    const type = req.body?.type === 'receita' ? 'receita' : 'despesa';
    const category = sanitizeText(req.body?.category || 'Geral', 60);
    const description = sanitizeText(req.body?.description, 200);
    const amountCents = Math.max(1, Number.parseInt(req.body?.amount_cents, 10) || 0);
    const paymentMethod = sanitizeText(req.body?.payment_method || 'pix', 40);
    if (!description) return res.status(400).json({ error: 'Descrição obrigatória.' });
    const now = Date.now();
    const info = db.prepare(`
      INSERT INTO financial_transactions (type, category, description, amount_cents, payment_method, is_demo, occurred_at, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?)
    `).run(type, category, description, amountCents, paymentMethod, now, now);
    res.status(201).json({ transaction: db.prepare('SELECT * FROM financial_transactions WHERE id = ?').get(info.lastInsertRowid) });
  });

  app.delete('/api/admin/finance/transactions/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM financial_transactions WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // Cupons
  app.post('/api/admin/coupons', requireAdmin, (req, res) => {
    const code = sanitizeText(req.body?.code, 40).toUpperCase();
    if (!code) return res.status(400).json({ error: 'Código do cupom obrigatório.' });
    const discountType = req.body?.discount_type === 'fixed' ? 'fixed' : 'percent';
    const discountValue = Math.max(1, Number.parseInt(req.body?.discount_value, 10) || 10);
    const minOrderCents = Math.max(0, Number.parseInt(req.body?.min_order_cents, 10) || 0);
    db.prepare(`
      INSERT INTO coupons (code, discount_type, discount_value, min_order_cents, active, created_at)
      VALUES (?, ?, ?, ?, 1, ?)
      ON CONFLICT(code) DO UPDATE SET discount_type = excluded.discount_type, discount_value = excluded.discount_value, min_order_cents = excluded.min_order_cents, active = 1
    `).run(code, discountType, discountValue, minOrderCents, Date.now());
    res.status(201).json({ coupons: db.prepare('SELECT * FROM coupons ORDER BY id DESC').all() });
  });

  app.delete('/api/admin/coupons/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM coupons WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // Configurações da loja
  app.patch('/api/admin/settings', requireAdmin, (req, res) => {
    const allowed = ['store_name', 'store_tagline', 'whatsapp_number', 'instagram_handle', 'free_shipping_min_cents', 'demo_banner_text'];
    const upsert = db.prepare(`
      INSERT INTO store_settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    for (const k of allowed) {
      if (req.body?.[k] !== undefined) {
        upsert.run(k, sanitizeText(String(req.body[k]), 300));
      }
    }
    const settingsRows = db.prepare('SELECT key, value FROM store_settings').all();
    res.json({ settings: Object.fromEntries(settingsRows.map((r) => [r.key, r.value])) });
  });

  // Contas (Usuários & Clientes)
  app.post('/api/admin/users', requireAdmin, (req, res) => {
    const name = sanitizeText(req.body?.name, 100);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const phone = sanitizeText(req.body?.phone || '', 40);
    const role = ['admin', 'operador', 'cliente'].includes(req.body?.role) ? req.body.role : 'cliente';
    const password = String(req.body?.password || '');

    if (!name || !email) return res.status(400).json({ error: 'Nome e e-mail são obrigatórios.' });
    const pwdCheck = validateStrongPassword(password, email);
    if (!pwdCheck.valid) return res.status(400).json({ error: pwdCheck.issues.join(', ') });

    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (exists) return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });

    const { hash, salt } = hashPassword(password);
    const info = db.prepare(`
      INSERT INTO users (name, email, phone, role, password_hash, password_salt, active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(name, email, phone, role, hash, salt, Date.now());

    const created = db.prepare('SELECT id, name, email, phone, role, active, created_at FROM users WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ user: created });
  });

  app.patch('/api/admin/users/:id/role', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const role = ['admin', 'operador', 'cliente'].includes(req.body?.role) ? req.body.role : null;
    if (!role) return res.status(400).json({ error: 'Perfil inválido.' });
    if (id === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: 'Você não pode rebaixar sua própria conta.' });
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
    res.json({ user: db.prepare('SELECT id, name, email, phone, role, active, created_at FROM users WHERE id = ?').get(id) });
  });

  app.patch('/api/admin/users/:id/active', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Você não pode desativar sua própria conta.' });
    }
    const target = db.prepare('SELECT active FROM users WHERE id = ?').get(id);
    if (!target) return res.status(404).json({ error: 'Conta não encontrada.' });
    const nextActive = target.active ? 0 : 1;
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(nextActive, id);
    res.json({ active: Boolean(nextActive) });
  });

  app.patch('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const orderStatus = sanitizeText(req.body?.order_status, 60);
    const trackingCode = sanitizeText(req.body?.tracking_code || '', 60);
    db.prepare('UPDATE orders SET order_status = ?, tracking_code = ?, updated_at = ? WHERE id = ?')
      .run(orderStatus, trackingCode, Date.now(), id);
    res.json({ order: db.prepare('SELECT * FROM orders WHERE id = ?').get(id) });
  });

  app.get('/api/admin/conversations', requireAdmin, (_req, res) => {
    const contacts = db.prepare(`
      SELECT uc.*,
        (SELECT body FROM unified_messages WHERE contact_id = uc.id ORDER BY created_at DESC LIMIT 1) AS last_message
      FROM unified_contacts uc
      ORDER BY uc.last_seen_at DESC
      LIMIT 60
    `).all();
    res.json({ contacts });
  });

  app.get('/api/admin/conversations/:id', requireAdmin, (req, res) => {
    const contact = db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(Number(req.params.id));
    if (!contact) return res.status(404).json({ error: 'Contato não encontrado.' });
    const messages = listMessages(db, contact.id, 100);
    res.json({ contact, messages });
  });

  app.post('/api/admin/conversations/:id/reply', requireAdmin, (req, res) => {
    const contact = db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(Number(req.params.id));
    if (!contact) return res.status(404).json({ error: 'Contato não encontrado.' });
    const body = sanitizeText(req.body?.message, 1500);
    if (!body) return res.status(400).json({ error: 'Mensagem vazia.' });
    const msg = appendMessage(db, {
      contactId: contact.id,
      channel: contact.last_channel || 'site',
      direction: 'out',
      senderName: req.user.name,
      body
    });
    res.json({ message: msg });
  });

  app.post('/api/admin/conversations/:id/toggle-bot', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const contact = db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(id);
    if (!contact) return res.status(404).json({ error: 'Contato não encontrado.' });
    const paused = contact.bot_paused ? 0 : 1;
    db.prepare('UPDATE unified_contacts SET bot_paused = ?, assigned_human = ? WHERE id = ?')
      .run(paused, paused ? req.user.name : '', id);
    res.json({ bot_paused: Boolean(paused) });
  });

  // ===== SPA + SEO Meta Injection for /produto/:slug =====
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR, { index: false }));
  }

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/media/') || req.path.startsWith('/feed/')) {
      return next();
    }
    const indexPath = fs.existsSync(path.join(DIST_DIR, 'index.html'))
      ? path.join(DIST_DIR, 'index.html')
      : path.join(ROOT_DIR, 'index.html');

    if (!fs.existsSync(indexPath)) {
      return res.status(404).send('Build do frontend ainda não gerado.');
    }

    let html = fs.readFileSync(indexPath, 'utf8');
    const prodMatch = req.path.match(/^\/produto\/([^/]+)/);
    if (prodMatch) {
      const slug = sanitizeText(prodMatch[1], 180);
      const prod = db.prepare(`
        SELECT p.*, (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS image_url
        FROM products p WHERE p.slug = ? AND p.active = 1
      `).get(slug);
      if (prod) {
        const fullImg = prod.image_url?.startsWith('http') ? prod.image_url : `${SITE_URL}${prod.image_url || ''}`;
        const priceStr = (prod.price_cents / 100).toFixed(2);
        const ldJson = JSON.stringify({
          '@context': 'https://schema.org/',
          '@type': 'Product',
          name: prod.name,
          sku: prod.sku,
          brand: { '@type': 'Brand', name: prod.brand },
          image: [fullImg],
          description: prod.short_description,
          offers: {
            '@type': 'Offer',
            priceCurrency: 'BRL',
            price: priceStr,
            availability: prod.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
          }
        });
        const headInject = `
          <title>${escapeHtml(prod.name)} — Loja Modelo</title>
          <meta property="og:title" content="${escapeHtml(prod.name)}" />
          <meta property="og:description" content="${escapeHtml(prod.short_description || prod.name)}" />
          <meta property="og:image" content="${escapeHtml(fullImg)}" />
          <meta itemprop="price" content="${priceStr}" />
          <script type="application/ld+json">${ldJson}</script>
        `;
        html = html.replace(/<title>[\s\S]*?<\/title>/i, headInject);
      }
    }
    res.send(html);
  });

  return app;
}

function escapeHtml(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildLocalAssistantReply(db, userText, contact) {
  const q = userText.toLowerCase();
  if (/pre[cç]o|valor|quanto|tem |lego|barbie|nerf|fone|teclado|mouse|headset|tablet/i.test(q)) {
    const terms = q.replace(/[^\w\sáéíóúâêôãõç]/gi, ' ').split(/\s+/).filter((w) => w.length >= 3);
    let matches = [];
    for (const t of terms) {
      matches = db.prepare(`
        SELECT slug, name, price_cents FROM products
        WHERE active = 1 AND (LOWER(name) LIKE ? OR LOWER(category_slug) LIKE ?)
        LIMIT 3
      `).all(`%${t}%`, `%${t}%`);
      if (matches.length > 0) break;
    }
    if (matches.length > 0) {
      const list = matches
        .map((m) => `• ${m.name} — R$ ${(m.price_cents / 100).toFixed(2).replace('.', ',')} (/produto/${m.slug})`)
        .join('\n');
      return `Encontrei estas opções no catálogo da Loja Modelo:\n${list}\n\nLembrando que este site é demonstrativo e nenhuma compra é cobrada. Se quiser continuar esta conversa no Instagram com o seu código ${contact.contact_code}, clique em "Continuar no Instagram" aqui no chat!`;
    }
  }
  if (/paga|pix|cart[aã]o|boleto|compra|frete|entrega/i.test(q)) {
    return `Você pode testar todo o carrinho, cálculo de frete por CEP e o checkout com Pix, cartão ou boleto! Por ser uma loja modelo, o QR Code gerado leva apenas a um aviso de demonstração e nada é cobrado. Código da sua conversa: ${contact.contact_code}.`;
  }
  return `Entendi! Este atendimento já está registrado no seu perfil unificado (${contact.contact_code}). Você pode navegar pelos produtos, simular uma compra (cupom MODELO10 dá 10% de desconto demo) ou clicar em "Continuar no Instagram" para testar a continuidade entre canais.`;
}

// Inicia servidor se executado diretamente
const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Loja Modelo rodando em http://localhost:${PORT}`);
  });
}

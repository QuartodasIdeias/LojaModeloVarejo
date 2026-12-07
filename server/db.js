import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let dbInstance = null;

export function getDb(customPath) {
  if (dbInstance && !customPath) return dbInstance;
  const dbPath = customPath || process.env.DB_PATH || path.join(__dirname, '..', 'data', 'lojamodelo.sqlite');
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(db);
  seedDefaults(db);
  if (!customPath) dbInstance = db;
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'cliente' CHECK (role IN ('admin','operador','cliente')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      sku TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL DEFAULT 'geral',
      short_description TEXT DEFAULT '',
      description_html TEXT DEFAULT '',
      original_price_cents INTEGER NOT NULL DEFAULT 0,
      price_cents INTEGER NOT NULL DEFAULT 0,
      cost_cents INTEGER NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 10,
      weight_grams INTEGER NOT NULL DEFAULT 500,
      height_cm INTEGER NOT NULL DEFAULT 12,
      width_cm INTEGER NOT NULL DEFAULT 18,
      length_cm INTEGER NOT NULL DEFAULT 24,
      active INTEGER NOT NULL DEFAULT 1,
      featured INTEGER NOT NULL DEFAULT 0,
      source_url TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      local_path TEXT DEFAULT '',
      source_url TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      discount_type TEXT NOT NULL DEFAULT 'percent' CHECK (discount_type IN ('percent','fixed')),
      discount_value INTEGER NOT NULL DEFAULT 10,
      min_order_cents INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      is_demo INTEGER NOT NULL DEFAULT 1,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT DEFAULT '',
      customer_cpf TEXT DEFAULT '',
      shipping_cep TEXT DEFAULT '',
      shipping_address TEXT DEFAULT '',
      shipping_method TEXT NOT NULL DEFAULT 'Retirada / Simulado',
      shipping_cents INTEGER NOT NULL DEFAULT 0,
      coupon_code TEXT DEFAULT '',
      discount_cents INTEGER NOT NULL DEFAULT 0,
      subtotal_cents INTEGER NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'pix_demo',
      payment_status TEXT NOT NULL DEFAULT 'demo_aguardando',
      order_status TEXT NOT NULL DEFAULT 'aguardando_demonstracao',
      demo_qr_url TEXT DEFAULT '',
      tracking_code TEXT DEFAULT '',
      unified_contact_id INTEGER DEFAULT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL,
      sku TEXT DEFAULT '',
      name TEXT NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      image_url TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS unified_contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_code TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT 'Visitante',
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      ig_user_id TEXT DEFAULT '',
      ig_username TEXT DEFAULT '',
      fb_user_id TEXT DEFAULT '',
      site_session_id TEXT DEFAULT '',
      bot_paused INTEGER NOT NULL DEFAULT 0,
      assigned_human TEXT DEFAULT '',
      last_channel TEXT NOT NULL DEFAULT 'site',
      last_seen_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS unified_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id INTEGER NOT NULL REFERENCES unified_contacts(id) ON DELETE CASCADE,
      channel TEXT NOT NULL DEFAULT 'site' CHECK (channel IN ('site','instagram','facebook','whatsapp')),
      direction TEXT NOT NULL DEFAULT 'in' CHECK (direction IN ('in','out','system')),
      sender_name TEXT DEFAULT '',
      body TEXT NOT NULL,
      metadata_json TEXT DEFAULT '{}',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('entrada','saida','ajuste')),
      quantity INTEGER NOT NULL,
      unit_cost_cents INTEGER NOT NULL DEFAULT 0,
      reason TEXT DEFAULT '',
      user_name TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN ('receita','despesa')),
      category TEXT NOT NULL DEFAULT 'Geral',
      description TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      payment_method TEXT DEFAULT 'pix',
      order_id INTEGER DEFAULT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      occurred_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_slug, active);
    CREATE INDEX IF NOT EXISTS idx_product_images_pid ON product_images(product_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_unified_contacts_ig ON unified_contacts(ig_user_id);
    CREATE INDEX IF NOT EXISTS idx_unified_contacts_site ON unified_contacts(site_session_id);
    CREATE INDEX IF NOT EXISTS idx_unified_messages_cid ON unified_messages(contact_id, created_at);
  `);

  // Migração segura para bancos existentes
  const cols = db.prepare("PRAGMA table_info(products)").all().map((c) => c.name);
  if (!cols.includes('cost_cents')) {
    db.exec('ALTER TABLE products ADD COLUMN cost_cents INTEGER NOT NULL DEFAULT 0;');
  }
}

function seedDefaults(db) {
  const now = Date.now();
  const settings = {
    store_name: 'Loja Modelo',
    store_tagline: 'Vitrine Demonstrativa · Automação O Quarto das Ideias',
    demo_mode: 'true',
    demo_banner_text: 'LOJA DEMONSTRATIVA — Nenhuma venda é efetivada. Pagamentos e QR Codes exibem apenas o aviso de modelo.',
    whatsapp_number: process.env.WHATSAPP_QUARTODASIDEIAS || '558179050217',
    instagram_handle: process.env.INSTAGRAM_HANDLE || 'lojamodelooqdi',
    free_shipping_min_cents: '29900'
  };
  const upsertSetting = db.prepare(`INSERT OR IGNORE INTO store_settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of Object.entries(settings)) {
    upsertSetting.run(k, v);
  }

  const adminEmail = (process.env.ADMIN_EMAIL || 'oquartodasideias@gmail.com').toLowerCase();
  const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
  if (!existingAdmin) {
    const initialPass = process.env.ADMIN_INITIAL_PASSWORD || 'Quarto@2026!';
    const { hash, salt } = hashPassword(initialPass);
    db.prepare(`
      INSERT INTO users (name, email, phone, role, password_hash, password_salt, active, created_at)
      VALUES (?, ?, ?, 'admin', ?, ?, 1, ?)
    `).run('Mário Andrade (Admin)', adminEmail, '558179050217', hash, salt, now);
  }

  const existingCoupon = db.prepare('SELECT id FROM coupons WHERE code = ?').get('MODELO10');
  if (!existingCoupon) {
    db.prepare(`
      INSERT INTO coupons (code, discount_type, discount_value, min_order_cents, active, created_at)
      VALUES ('MODELO10', 'percent', 10, 5000, 1, ?)
    `).run(now);
  }

  // Auto-seed do catálogo a partir de data/catalog-seed.json quando o banco inicia vazio (ex: Render)
  const productCount = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  const seedFile = path.join(__dirname, '..', 'data', 'catalog-seed.json');
  if (productCount === 0 && fs.existsSync(seedFile) && !process.env.SKIP_CATALOG_SEED) {
    try {
      const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
      const insCat = db.prepare(`
        INSERT OR IGNORE INTO categories (slug, name, description, sort_order)
        VALUES (?, ?, ?, ?)
      `);
      for (const c of seed.categories || []) {
        insCat.run(c.slug, c.name, c.description || '', c.sort_order || 0);
      }

      const insProd = db.prepare(`
        INSERT OR IGNORE INTO products (
          slug, sku, name, brand, category_slug, short_description, description_html,
          original_price_cents, price_cents, cost_cents, stock, weight_grams, height_cm, width_cm, length_cm,
          active, featured, source_url, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of seed.products || []) {
        insProd.run(
          p.slug, p.sku, p.name, p.brand || '', p.category_slug || 'geral',
          p.short_description || '', p.description_html || '',
          p.original_price_cents || 0, p.price_cents || 0, p.cost_cents || 0,
          p.stock ?? 10, p.weight_grams || 500, p.height_cm || 12, p.width_cm || 18, p.length_cm || 24,
          p.active ?? 1, p.featured ?? 0, p.source_url || '', now, now
        );
      }

      const getProdId = db.prepare('SELECT id FROM products WHERE slug = ?');
      const insImg = db.prepare('INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, ?)');
      for (const im of seed.images || []) {
        const row = getProdId.get(im.product_slug);
        if (row) insImg.run(row.id, im.url, im.sort_order || 0);
      }
    } catch (err) {
      console.error('Aviso: falha ao carregar catalog-seed.json:', err.message);
    }
  }
}

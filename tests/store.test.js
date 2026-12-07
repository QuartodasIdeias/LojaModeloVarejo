import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
process.env.SKIP_CATALOG_SEED = '1';
import { createApp } from '../server/index.js';
import { getDb } from '../server/db.js';

function startTestServer() {
  const db = getDb(':memory:');
  db.prepare(`
    INSERT INTO categories (slug, name, description, sort_order)
    VALUES ('brinquedos', 'Brinquedos', 'Teste', 1)
  `).run();
  const now = Date.now();
  const info = db.prepare(`
    INSERT INTO products (
      slug, sku, name, brand, category_slug, short_description, description_html,
      original_price_cents, price_cents, stock, active, featured, created_at, updated_at
    ) VALUES ('lego-teste', 'SKU-1', 'Lego Teste', 'Lego', 'brinquedos', 'Desc', '<p>Desc</p>', 50000, 40000, 5, 1, 1, ?, ?)
  `).run(now, now);
  db.prepare(`INSERT INTO product_images (product_id, url, sort_order) VALUES (?, '/media/brand/logo-icon.jpg', 0)`).run(info.lastInsertRowid);

  // Nota: createApp(':memory:') cria nova instância :memory:; para compartilhar o mesmo DB em memória,
  // vamos usar um arquivo temporário ou testar via rotas após seed.
  return db;
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('Fluxo completo: catálogo, pedido demo com QR Code de aviso, chat cross-canal e admin', async () => {
  const tmpDb = path.join(os.tmpdir(), `lojamodelo-test-${Date.now()}.sqlite`);
  const db = getDb(tmpDb);
  const now = Date.now();
  db.prepare(`INSERT OR IGNORE INTO categories (slug, name, description, sort_order) VALUES ('brinquedos', 'Brinquedos', 'Teste', 1)`).run();
  const info = db.prepare(`
    INSERT INTO products (
      slug, sku, name, brand, category_slug, short_description, description_html,
      original_price_cents, price_cents, stock, active, featured, created_at, updated_at
    ) VALUES ('lego-teste', 'SKU-1', 'Lego Teste', 'Lego', 'brinquedos', 'Desc', '<p>Desc</p>', 50000, 40000, 5, 1, 1, ?, ?)
  `).run(now, now);
  const productId = Number(info.lastInsertRowid);
  db.prepare(`INSERT INTO product_images (product_id, url, sort_order) VALUES (?, '/media/brand/logo-icon.jpg', 0)`).run(productId);

  const app = createApp(tmpDb);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Catálogo e feed
    const feedRes = await fetch(`${baseUrl}/feed/produtos.json`);
    assert.equal(feedRes.status, 200);
    const feedData = await feedRes.json();
    assert.equal(feedData.demo_mode, true);
    assert.equal(feedData.items.length, 1);

    // 2. Pedido Demo + QR Code apontando para aviso
    const orderRes = await fetch(`${baseUrl}/api/orders/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId, quantity: 1 }],
        couponCode: 'MODELO10',
        shippingCep: '53401000',
        paymentMethod: 'pix_demo',
        customerName: 'Cliente Teste',
        customerEmail: 'cliente@teste.com'
      })
    });
    assert.equal(orderRes.status, 201);
    const { order } = await orderRes.json();
    assert.equal(order.is_demo, true);
    assert.equal(order.discount_cents, 4000); // 10% de 40000
    assert.match(order.demo_qr_url, /\/demo\/pagamento\/LM-\d+/);
    assert.ok(order.qr_data_url.startsWith('data:image/png;base64,'));

    // 3. Chat cross-canal: Instagram -> Site
    const n8nSecret = process.env.N8N_WEBHOOK_SECRET || 'dev_n8n_secret_lojamodelo';
    const igMsgRes = await fetch(`${baseUrl}/api/integrations/n8n/social-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-n8n-secret': n8nSecret },
      body: JSON.stringify({
        channel: 'instagram',
        externalId: 'ig_99999',
        username: 'maria_cliente',
        displayName: 'Maria Silva',
        direction: 'in',
        body: 'Oi, quero saber do Lego Teste!',
        productSlug: 'lego-teste'
      })
    });
    assert.equal(igMsgRes.status, 200);
    const igData = await igMsgRes.json();
    assert.ok(igData.signedProductLink.includes('?c='));
    const cToken = new URL(igData.signedProductLink).searchParams.get('c');

    // Visitante abre o site com o token assinado
    const siteSessionRes = await fetch(`${baseUrl}/api/chat/session?c=${encodeURIComponent(cToken)}`);
    assert.equal(siteSessionRes.status, 200);
    const sessionData = await siteSessionRes.json();
    assert.equal(sessionData.linkedFromSocial, true);
    assert.equal(sessionData.contact.ig_username, 'maria_cliente');
    assert.ok(sessionData.messages.some((m) => m.body.includes('Lego Teste') && m.channel === 'instagram'));

    // 4. Segurança Admin
    const unauthAdmin = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(unauthAdmin.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'oquartodasideias@gmail.com',
        password: process.env.ADMIN_INITIAL_PASSWORD || 'Quarto@2026!'
      })
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie');

    const authAdmin = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { cookie }
    });
    assert.equal(authAdmin.status, 200);
    const ovData = await authAdmin.json();
    assert.equal(ovData.metrics.totalOrders, 1);

    // 5. Admin: cadastrar produto, movimentar estoque e contabilidade (DRE + CSV)
    const createProdRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'Produto Novo Admin',
        sku: 'ADM-01',
        category_slug: 'eletronicos',
        price_cents: 15000,
        cost_cents: 8000,
        stock: 12
      })
    });
    assert.equal(createProdRes.status, 201);
    const { product: newProd } = await createProdRes.json();

    const invRes = await fetch(`${baseUrl}/api/admin/finance/inventory-move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ productId: newProd.id, type: 'entrada', quantity: 8, unitCostCents: 8000, reason: 'Reposição' })
    });
    assert.equal(invRes.status, 201);
    const invData = await invRes.json();
    assert.equal(invData.newStock, 20);

    const txRes = await fetch(`${baseUrl}/api/admin/finance/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ type: 'despesa', category: 'Marketing', description: 'Anúncio IG', amount_cents: 5000 })
    });
    assert.equal(txRes.status, 201);

    const finRes = await fetch(`${baseUrl}/api/admin/finance/dashboard`, { headers: { cookie } });
    assert.equal(finRes.status, 200);
    const finData = await finRes.json();
    assert.equal(finData.dre.expenses_cents, 5000);
    assert.equal(finData.productRanking.length, 1);
    assert.equal(finData.productRanking[0].units_sold, 1);
    assert.equal(finData.customerPurchases.length, 1);

    // 6. Admin: criar conta de operador e alterar perfil
    const newUserRes = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'Operador Loja',
        email: 'operador@lojamodelo.com.br',
        role: 'operador',
        password: 'OpPassword@2026!'
      })
    });
    assert.equal(newUserRes.status, 201);
    const { user: createdOp } = await newUserRes.json();
    assert.equal(createdOp.role, 'operador');

    const csvRes = await fetch(`${baseUrl}/api/admin/finance/export.csv`, { headers: { cookie } });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Anúncio IG'));
  } finally {
    server.close();
    try { fs.unlinkSync(tmpDb); } catch {}
  }
});

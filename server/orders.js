import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { sanitizeText } from './security.js';

export function calculateShippingDemo(cepRaw, subtotalCents, freeShippingMinCents = 29900) {
  const cep = String(cepRaw || '').replace(/\D/g, '');
  if (cep.length !== 8) {
    throw new Error('Informe um CEP válido com 8 dígitos.');
  }
  const regionDigit = Number(cep[0]);
  const basePac = 1690 + regionDigit * 180;
  const baseSedex = 3290 + regionDigit * 260;
  const isFree = Number(subtotalCents) >= Number(freeShippingMinCents);

  return [
    {
      id: 'pac_demo',
      name: 'PAC Correios (Simulado)',
      days: `${4 + (regionDigit % 4)} a ${7 + (regionDigit % 4)} dias úteis`,
      price_cents: isFree ? 0 : basePac,
      free: isFree
    },
    {
      id: 'sedex_demo',
      name: 'SEDEX Expresso (Simulado)',
      days: `${1 + (regionDigit % 2)} a ${3 + (regionDigit % 2)} dias úteis`,
      price_cents: baseSedex,
      free: false
    },
    {
      id: 'retirada_demo',
      name: 'Retirada na Loja (Simulado)',
      days: 'Disponível em 2 horas (simulação)',
      price_cents: 0,
      free: true
    }
  ];
}

export async function createDemoOrder(db, payload, siteUrl) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) {
    throw new Error('O carrinho está vazio.');
  }

  const getProduct = db.prepare(`
    SELECT p.id, p.slug, p.sku, p.name, p.price_cents, p.stock,
      (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) AS image_url
    FROM products p
    WHERE p.id = ? AND p.active = 1
  `);

  const resolvedItems = [];
  let subtotalCents = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.min(20, Number.parseInt(item.quantity, 10) || 1));
    const prod = getProduct.get(Number(item.productId));
    if (!prod) throw new Error('Um dos produtos do carrinho não está mais disponível.');
    subtotalCents += prod.price_cents * qty;
    resolvedItems.push({
      product_id: prod.id,
      sku: prod.sku,
      name: prod.name,
      unit_price_cents: prod.price_cents,
      quantity: qty,
      image_url: prod.image_url || ''
    });
  }

  // Cupom
  let discountCents = 0;
  let couponCode = '';
  if (payload.couponCode) {
    const cleanCode = sanitizeText(payload.couponCode, 40).toUpperCase();
    const coupon = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(cleanCode);
    if (coupon && subtotalCents >= coupon.min_order_cents) {
      couponCode = coupon.code;
      if (coupon.discount_type === 'percent') {
        discountCents = Math.round((subtotalCents * coupon.discount_value) / 100);
      } else {
        discountCents = Math.min(subtotalCents, coupon.discount_value);
      }
    }
  }

  // Frete simulado
  let shippingCents = 0;
  let shippingMethod = 'Retirada na Loja (Simulado)';
  const cepClean = String(payload.shippingCep || '').replace(/\D/g, '');
  if (cepClean.length === 8) {
    const settingRow = db.prepare("SELECT value FROM store_settings WHERE key = 'free_shipping_min_cents'").get();
    const freeMin = Number(settingRow?.value || 29900);
    const quotes = calculateShippingDemo(cepClean, subtotalCents, freeMin);
    const chosen = quotes.find((q) => q.id === payload.shippingMethodId) || quotes[0];
    shippingCents = chosen.price_cents;
    shippingMethod = chosen.name;
  }

  const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);
  const orderCode = `LM-${crypto.randomInt(100000, 999999)}`;
  const cleanSiteUrl = String(siteUrl || 'http://localhost:3090').replace(/\/+$/, '');
  // O QR Code NUNCA é um payload Pix real; aponta para a página de aviso de modelo da própria loja!
  const demoQrUrl = `${cleanSiteUrl}/demo/pagamento/${orderCode}`;
  const qrDataUrl = await QRCode.toDataURL(demoQrUrl, {
    width: 280,
    margin: 2,
    color: { dark: '#0f172a', light: '#ffffff' }
  });

  const paymentMethod = ['pix_demo', 'cartao_demo', 'boleto_demo'].includes(payload.paymentMethod)
    ? payload.paymentMethod
    : 'pix_demo';

  const now = Date.now();
  const info = db.prepare(`
    INSERT INTO orders (
      order_code, is_demo, customer_name, customer_email, customer_phone, customer_cpf,
      shipping_cep, shipping_address, shipping_method, shipping_cents,
      coupon_code, discount_cents, subtotal_cents, total_cents,
      payment_method, payment_status, order_status, demo_qr_url, unified_contact_id,
      created_at, updated_at
    ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    orderCode,
    sanitizeText(payload.customerName || 'Cliente Demonstração', 120),
    sanitizeText(payload.customerEmail || 'demo@lojamodelo.com.br', 120),
    sanitizeText(payload.customerPhone || '', 40),
    sanitizeText(payload.customerCpf || '000.000.000-00', 20),
    cepClean,
    sanitizeText(payload.shippingAddress || 'Endereço demonstrativo', 240),
    shippingMethod,
    shippingCents,
    couponCode,
    discountCents,
    subtotalCents,
    totalCents,
    paymentMethod,
    paymentMethod === 'cartao_demo' ? 'demo_simulado_aprovado' : 'demo_aguardando',
    paymentMethod === 'cartao_demo' ? 'pago_simulado' : 'aguardando_demonstracao',
    demoQrUrl,
    payload.unifiedContactId ? Number(payload.unifiedContactId) : null,
    now,
    now
  );

  const insertItem = db.prepare(`
    INSERT INTO order_items (order_id, product_id, sku, name, unit_price_cents, quantity, image_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const it of resolvedItems) {
    insertItem.run(info.lastInsertRowid, it.product_id, it.sku, it.name, it.unit_price_cents, it.quantity, it.image_url);
  }

  return {
    id: Number(info.lastInsertRowid),
    order_code: orderCode,
    is_demo: true,
    subtotal_cents: subtotalCents,
    discount_cents: discountCents,
    shipping_cents: shippingCents,
    total_cents: totalCents,
    shipping_method: shippingMethod,
    payment_method: paymentMethod,
    payment_status: paymentMethod === 'cartao_demo' ? 'demo_simulado_aprovado' : 'demo_aguardando',
    demo_qr_url: demoQrUrl,
    qr_data_url: qrDataUrl,
    items: resolvedItems
  };
}

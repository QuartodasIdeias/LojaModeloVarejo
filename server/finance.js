import { sanitizeText } from './security.js';

export function registerInventoryMovement(db, { productId, type, quantity, unitCostCents = 0, reason = '', userName = 'Admin' }) {
  const pid = Number(productId);
  const qty = Number.parseInt(quantity, 10);
  if (!Number.isFinite(qty) || qty === 0) {
    throw new Error('Quantidade inválida para movimentação.');
  }

  const prod = db.prepare('SELECT id, name, stock, cost_cents FROM products WHERE id = ?').get(pid);
  if (!prod) throw new Error('Produto não encontrado.');

  let nextStock = prod.stock;
  if (type === 'entrada') {
    nextStock = prod.stock + Math.abs(qty);
  } else if (type === 'saida') {
    nextStock = Math.max(0, prod.stock - Math.abs(qty));
  } else if (type === 'ajuste') {
    nextStock = Math.max(0, qty);
  } else {
    throw new Error('Tipo de movimentação inválido.');
  }

  const now = Date.now();
  const costToSave = Number(unitCostCents) > 0 ? Number(unitCostCents) : prod.cost_cents;

  db.prepare('UPDATE products SET stock = ?, cost_cents = ?, updated_at = ? WHERE id = ?')
    .run(nextStock, costToSave, now, pid);

  const info = db.prepare(`
    INSERT INTO inventory_movements (product_id, type, quantity, unit_cost_cents, reason, user_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(pid, type, Math.abs(qty), costToSave, sanitizeText(reason, 200), sanitizeText(userName, 80), now);

  // Se for compra/entrada com custo informado e motivo indicar compra, opcionalmente pode registrar despesa via rota própria
  return {
    movementId: Number(info.lastInsertRowid),
    productId: pid,
    previousStock: prod.stock,
    newStock: nextStock
  };
}

export function getFinanceDashboard(db) {
  const manualReceitas = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total
    FROM financial_transactions
    WHERE type = 'receita'
  `).get().total;

  const manualDespesas = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total
    FROM financial_transactions
    WHERE type = 'despesa'
  `).get().total;

  const ordersStats = db.prepare(`
    SELECT
      COUNT(*) AS total_orders,
      COALESCE(SUM(total_cents), 0) AS gross_orders_cents,
      COALESCE(SUM(discount_cents), 0) AS total_discounts_cents,
      COALESCE(SUM(shipping_cents), 0) AS total_shipping_cents
    FROM orders
    WHERE order_status != 'cancelado'
  `).get();

  // CMV dos itens vendidos (quando cost_cents > 0)
  const cmvOrders = db.prepare(`
    SELECT COALESCE(SUM(oi.quantity * COALESCE(p.cost_cents, 0)), 0) AS total_cost
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    LEFT JOIN products p ON p.id = oi.product_id
    WHERE o.order_status != 'cancelado'
  `).get().total_cost;

  // Valor do estoque atual
  const stockValuation = db.prepare(`
    SELECT
      COALESCE(SUM(stock), 0) AS total_units,
      COALESCE(SUM(stock * cost_cents), 0) AS total_cost_cents,
      COALESCE(SUM(stock * price_cents), 0) AS total_sale_cents,
      COUNT(CASE WHEN stock <= 5 AND active = 1 THEN 1 END) AS low_stock_count
    FROM products
    WHERE active = 1
  `).get();

  const expensesByCategory = db.prepare(`
    SELECT category, COALESCE(SUM(amount_cents), 0) AS total_cents, COUNT(*) AS count
    FROM financial_transactions
    WHERE type = 'despesa'
    GROUP BY category
    ORDER BY total_cents DESC
  `).all();

  const transactions = db.prepare(`
    SELECT * FROM financial_transactions
    ORDER BY occurred_at DESC, id DESC
    LIMIT 100
  `).all();

  const movements = db.prepare(`
    SELECT m.*, p.name AS product_name, p.sku
    FROM inventory_movements m
    JOIN products p ON p.id = m.product_id
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 80
  `).all();

  const lowStockProducts = db.prepare(`
    SELECT id, sku, name, stock, price_cents, cost_cents
    FROM products
    WHERE active = 1 AND stock <= 5
    ORDER BY stock ASC, name ASC
  `).all();

  const productRanking = db.prepare(`
    SELECT
      oi.product_id,
      oi.sku,
      oi.name,
      oi.image_url,
      SUM(oi.quantity) AS units_sold,
      SUM(oi.unit_price_cents * oi.quantity) AS revenue_cents,
      COUNT(DISTINCT oi.order_id) AS orders_count
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.order_status != 'cancelado'
    GROUP BY oi.product_id, oi.name
    ORDER BY units_sold DESC, revenue_cents DESC
    LIMIT 20
  `).all();

  const customerPurchases = db.prepare(`
    SELECT
      LOWER(customer_email) AS customer_email,
      MAX(customer_name) AS customer_name,
      MAX(customer_phone) AS customer_phone,
      COUNT(*) AS orders_count,
      SUM(total_cents) AS total_spent_cents,
      MAX(created_at) AS last_order_at
    FROM orders
    WHERE order_status != 'cancelado'
    GROUP BY LOWER(customer_email)
    ORDER BY total_spent_cents DESC, last_order_at DESC
  `).all();

  const grossRevenueCents = Number(ordersStats.gross_orders_cents) + Number(manualReceitas);
  const netProfitCents = grossRevenueCents - Number(cmvOrders) - Number(manualDespesas);
  const marginPercent = grossRevenueCents > 0 ? Math.round((netProfitCents / grossRevenueCents) * 1000) / 10 : 0;

  return {
    dre: {
      gross_revenue_cents: grossRevenueCents,
      orders_revenue_cents: Number(ordersStats.gross_orders_cents),
      manual_revenue_cents: Number(manualReceitas),
      discounts_cents: Number(ordersStats.total_discounts_cents),
      shipping_cents: Number(ordersStats.total_shipping_cents),
      cmv_cents: Number(cmvOrders),
      expenses_cents: Number(manualDespesas),
      net_profit_cents: netProfitCents,
      margin_percent: marginPercent
    },
    stockValuation,
    expensesByCategory,
    transactions,
    movements,
    lowStockProducts,
    productRanking,
    customerPurchases
  };
}

export function buildFinanceCsv(db) {
  const rows = db.prepare(`
    SELECT id, type, category, description, amount_cents, payment_method, occurred_at
    FROM financial_transactions
    ORDER BY occurred_at DESC, id DESC
  `).all();

  const header = 'id,tipo,categoria,descricao,valor_brl,forma_pagamento,data\n';
  const lines = rows.map((r) => {
    const val = (r.amount_cents / 100).toFixed(2);
    const dt = new Date(r.occurred_at).toISOString().slice(0, 10);
    const desc = `"${String(r.description || '').replace(/"/g, '""')}"`;
    const cat = `"${String(r.category || '').replace(/"/g, '""')}"`;
    return `${r.id},${r.type},${cat},${desc},${val},${r.payment_method},${dt}`;
  });
  return header + lines.join('\n');
}

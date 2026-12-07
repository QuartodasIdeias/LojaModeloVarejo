import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  DollarSign,
  Download,
  Edit3,
  LogOut,
  Package,
  PauseCircle,
  PlayCircle,
  Plus,
  Settings,
  ShoppingCart,
  Tag,
  Trash2,
  TrendingUp,
  Users
} from 'lucide-react';
import { apiRequest, formatCurrency } from '../lib/api.js';

function centsFromReaisInput(val) {
  const num = Number.parseFloat(String(val || '0').replace(',', '.'));
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
}

function reaisFromCents(cents) {
  return (Number(cents || 0) / 100).toFixed(2);
}

export function AdminDashboard({ onNavigate }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('oquartodasideias@gmail.com');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  const [tab, setTab] = useState('products'); // 'orders' | 'products' | 'inventory' | 'finance' | 'chat' | 'settings'
  const [overview, setOverview] = useState(null);
  const [finance, setFinance] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [selectedContact, setSelectedContact] = useState(null);
  const [convMessages, setConvMessages] = useState([]);
  const [replyText, setReplyText] = useState('');

  // Modal / Form Produto
  const [showProdForm, setShowProdForm] = useState(false);
  const [editingProdId, setEditingProdId] = useState(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    sku: '',
    brand: '',
    category_slug: 'eletronicos',
    price: '',
    original_price: '',
    cost: '',
    stock: '10',
    image_url: '',
    short_description: '',
    featured: true
  });
  const [newCategoryName, setNewCategoryName] = useState('');

  // Form Estoque
  const [invForm, setInvForm] = useState({
    productId: '',
    type: 'entrada',
    quantity: '5',
    unitCost: '',
    reason: 'Reposição de fornecedor'
  });

  // Form Financeiro
  const [txForm, setTxForm] = useState({
    type: 'despesa',
    category: 'Fornecedores',
    description: '',
    amount: '',
    payment_method: 'pix'
  });

  // Form Cupom
  const [couponForm, setCouponForm] = useState({
    code: '',
    discount_type: 'percent',
    discount_value: '10',
    min_order: '0'
  });

  // Form Nova Conta
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'operador',
    password: ''
  });
  const [userFormError, setUserFormError] = useState('');

  // Form Settings
  const [settingsForm, setSettingsForm] = useState({
    store_name: '',
    store_tagline: '',
    whatsapp_number: '',
    instagram_handle: '',
    free_shipping_min: '299.00'
  });
  const [feedbackMsg, setFeedbackMsg] = useState('');

  useEffect(() => {
    apiRequest('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        if (res.user) loadAllData();
      })
      .finally(() => setChecking(false));
  }, []);

  async function loadAllData() {
    const [ov, fin, conv] = await Promise.all([
      apiRequest('/api/admin/overview'),
      apiRequest('/api/admin/finance/dashboard'),
      apiRequest('/api/admin/conversations')
    ]);
    setOverview(ov);
    setFinance(fin);
    setContacts(conv.contacts || []);
    if (ov.products?.[0] && !invForm.productId) {
      setInvForm((f) => ({ ...f, productId: String(ov.products[0].id) }));
    }
    if (ov.settings) {
      setSettingsForm({
        store_name: ov.settings.store_name || '',
        store_tagline: ov.settings.store_tagline || '',
        whatsapp_number: ov.settings.whatsapp_number || '',
        instagram_handle: ov.settings.instagram_handle || '',
        free_shipping_min: reaisFromCents(ov.settings.free_shipping_min_cents || 29900)
      });
    }
  }

  function notify(msg) {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(''), 3500);
  }

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      setUser(res.user);
      await loadAllData();
    } catch (err) {
      setLoginError(err.message);
    }
  }

  async function handleLogout() {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setOverview(null);
  }

  // ===== Produtos =====
  function openNewProduct() {
    setEditingProdId(null);
    setProdForm({
      name: '',
      sku: '',
      brand: '',
      category_slug: overview?.categories?.[0]?.slug || 'eletronicos',
      price: '',
      original_price: '',
      cost: '',
      stock: '10',
      image_url: '',
      short_description: '',
      featured: false
    });
    setShowProdForm(true);
  }

  function openEditProduct(p) {
    setEditingProdId(p.id);
    setProdForm({
      name: p.name,
      sku: p.sku,
      brand: p.brand,
      category_slug: p.category_slug,
      price: reaisFromCents(p.price_cents),
      original_price: p.original_price_cents ? reaisFromCents(p.original_price_cents) : '',
      cost: p.cost_cents ? reaisFromCents(p.cost_cents) : '',
      stock: String(p.stock),
      image_url: p.image_url || '',
      short_description: p.short_description || '',
      featured: Boolean(p.featured)
    });
    setShowProdForm(true);
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    const payload = {
      name: prodForm.name,
      sku: prodForm.sku,
      brand: prodForm.brand,
      category_slug: prodForm.category_slug,
      price_cents: centsFromReaisInput(prodForm.price),
      original_price_cents: centsFromReaisInput(prodForm.original_price),
      cost_cents: centsFromReaisInput(prodForm.cost),
      stock: Number.parseInt(prodForm.stock, 10) || 0,
      image_url: prodForm.image_url,
      short_description: prodForm.short_description,
      featured: prodForm.featured
    };

    if (editingProdId) {
      await apiRequest(`/api/admin/products/${editingProdId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      notify('Produto atualizado com sucesso!');
    } else {
      await apiRequest('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      notify('Novo produto adicionado à loja!');
    }
    setShowProdForm(false);
    await loadAllData();
  }

  async function handleDeleteProduct(p) {
    if (!window.confirm(`Remover "${p.name}" do catálogo?`)) return;
    await apiRequest(`/api/admin/products/${p.id}`, { method: 'DELETE' });
    notify('Produto removido.');
    await loadAllData();
  }

  async function handleToggleProduct(prod, field) {
    await apiRequest(`/api/admin/products/${prod.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ [field]: !prod[field] })
    });
    await loadAllData();
  }

  async function handleAddCategory(e) {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    await apiRequest('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ name: newCategoryName.trim() })
    });
    setNewCategoryName('');
    notify('Categoria criada!');
    await loadAllData();
  }

  // ===== Pedidos =====
  async function handleOrderStatus(orderId, newStatus) {
    const tracking = newStatus === 'enviado' ? `LM${String(orderId).padStart(6, '0')}BR` : '';
    await apiRequest(`/api/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ order_status: newStatus, tracking_code: tracking })
    });
    notify(`Pedido atualizado para ${newStatus}.`);
    await loadAllData();
  }

  // ===== Estoque =====
  async function handleInventoryMove(e) {
    e.preventDefault();
    await apiRequest('/api/admin/finance/inventory-move', {
      method: 'POST',
      body: JSON.stringify({
        productId: invForm.productId,
        type: invForm.type,
        quantity: Number.parseInt(invForm.quantity, 10),
        unitCostCents: centsFromReaisInput(invForm.unitCost),
        reason: invForm.reason
      })
    });
    notify('Movimentação de estoque registrada!');
    await loadAllData();
  }

  // ===== Financeiro / Contabilidade =====
  async function handleAddTransaction(e) {
    e.preventDefault();
    await apiRequest('/api/admin/finance/transactions', {
      method: 'POST',
      body: JSON.stringify({
        type: txForm.type,
        category: txForm.category,
        description: txForm.description,
        amount_cents: centsFromReaisInput(txForm.amount),
        payment_method: txForm.payment_method
      })
    });
    setTxForm((f) => ({ ...f, description: '', amount: '' }));
    notify('Lançamento contábil registrado!');
    await loadAllData();
  }

  async function handleDeleteTransaction(id) {
    await apiRequest(`/api/admin/finance/transactions/${id}`, { method: 'DELETE' });
    await loadAllData();
  }

  // ===== Cupons & Settings =====
  async function handleAddCoupon(e) {
    e.preventDefault();
    await apiRequest('/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: couponForm.code,
        discount_type: couponForm.discount_type,
        discount_value: couponForm.discount_type === 'percent'
          ? Number.parseInt(couponForm.discount_value, 10)
          : centsFromReaisInput(couponForm.discount_value),
        min_order_cents: centsFromReaisInput(couponForm.min_order)
      })
    });
    setCouponForm({ code: '', discount_type: 'percent', discount_value: '10', min_order: '0' });
    notify('Cupom salvo!');
    await loadAllData();
  }

  async function handleDeleteCoupon(id) {
    await apiRequest(`/api/admin/coupons/${id}`, { method: 'DELETE' });
    await loadAllData();
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    await apiRequest('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        store_name: settingsForm.store_name,
        store_tagline: settingsForm.store_tagline,
        whatsapp_number: settingsForm.whatsapp_number,
        instagram_handle: settingsForm.instagram_handle,
        free_shipping_min_cents: centsFromReaisInput(settingsForm.free_shipping_min)
      })
    });
    notify('Configurações da loja atualizadas!');
    await loadAllData();
  }

  // ===== Contas =====
  async function handleCreateUser(e) {
    e.preventDefault();
    setUserFormError('');
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(userForm)
      });
      setUserForm({ name: '', email: '', phone: '', role: 'operador', password: '' });
      notify('Conta criada com sucesso!');
      await loadAllData();
    } catch (err) {
      setUserFormError(err.message);
    }
  }

  async function handleChangeUserRole(userId, role) {
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role })
      });
      notify('Perfil atualizado!');
      await loadAllData();
    } catch (err) {
      notify(err.message);
    }
  }

  async function handleToggleUserActive(userId) {
    try {
      await apiRequest(`/api/admin/users/${userId}/active`, { method: 'PATCH' });
      notify('Status da conta atualizado!');
      await loadAllData();
    } catch (err) {
      notify(err.message);
    }
  }

  // ===== Chat =====
  async function openConversation(c) {
    const res = await apiRequest(`/api/admin/conversations/${c.id}`);
    setSelectedContact(res.contact);
    setConvMessages(res.messages || []);
  }

  async function handleSendReply(e) {
    e.preventDefault();
    if (!replyText.trim() || !selectedContact) return;
    await apiRequest(`/api/admin/conversations/${selectedContact.id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ message: replyText })
    });
    setReplyText('');
    await openConversation(selectedContact);
  }

  async function handleToggleBot() {
    if (!selectedContact) return;
    await apiRequest(`/api/admin/conversations/${selectedContact.id}/toggle-bot`, { method: 'POST' });
    await openConversation(selectedContact);
  }

  if (checking) {
    return <div className="p-10 text-center text-sm text-zinc-200">Verificando sessão...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-zinc-900">
        <div className="rounded-3xl border border-white/30 bg-zinc-100/95 backdrop-blur-md p-8 shadow-2xl space-y-5">
          <div>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-zinc-900 mb-3"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Voltar à loja
            </button>
            <h1 className="font-display text-2xl font-bold text-zinc-900">Painel do Lojista</h1>
            <p className="text-xs text-zinc-500 mt-1">
              Gerencie produtos, estoque, contabilidade (DRE), pedidos e atendimento unificado.
            </p>
          </div>
          <form onSubmit={handleLogin} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-mail"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Senha"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm"
            />
            {loginError && <p className="text-xs font-semibold text-red-600">{loginError}</p>}
            <button
              type="submit"
              className="w-full rounded-xl bg-zinc-900 py-2.5 text-sm font-bold text-white hover:bg-zinc-800"
            >
              Entrar no Painel
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 space-y-6 rounded-3xl bg-zinc-100/95 backdrop-blur-md my-6 text-zinc-900 shadow-2xl">
      {/* Topo */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-900">Gestão Completa · Loja Modelo</h1>
          <p className="text-xs text-zinc-500">Conectado como {user.name} ({user.email})</p>
        </div>
        <div className="flex items-center gap-2">
          {feedbackMsg && (
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
              {feedbackMsg}
            </span>
          )}
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-xs font-semibold hover:bg-zinc-50"
          >
            Ver Loja
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-full bg-zinc-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <LogOut className="h-3.5 w-3.5" /> Sair
          </button>
        </div>
      </div>

      {/* KPIs */}
      {overview && finance && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <Package className="h-4 w-4" /> Produtos Ativos
            </div>
            <div className="mt-1 font-mono-tech text-2xl font-bold">{overview.metrics.totalProducts}</div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <Boxes className="h-4 w-4" /> Estoque Total
            </div>
            <div className="mt-1 font-mono-tech text-2xl font-bold">
              {finance.stockValuation.total_units} un.
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <ShoppingCart className="h-4 w-4" /> Pedidos
            </div>
            <div className="mt-1 font-mono-tech text-2xl font-bold">{overview.metrics.totalOrders}</div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <TrendingUp className="h-4 w-4" /> Receita Bruta
            </div>
            <div className="mt-1 font-mono-tech text-2xl font-bold text-emerald-700">
              {formatCurrency(finance.dre.gross_revenue_cents)}
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <Users className="h-4 w-4" /> Contatos Unificados
            </div>
            <div className="mt-1 font-mono-tech text-2xl font-bold">
              {overview.metrics.totalContacts}
              <span className="ml-1.5 text-xs font-normal text-pink-600">
                ({overview.metrics.linkedContacts} IG)
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
        {[
          ['products', 'Produtos & Categorias'],
          ['inventory', 'Estoque'],
          ['finance', 'Contabilidade & DRE'],
          ['orders', 'Vendas & Ranking'],
          ['accounts', 'Contas & Clientes'],
          ['chat', 'Atendimento (Site + IG)'],
          ['settings', 'Cupons & Configurações']
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
              tab === id ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ABA PRODUTOS & CATEGORIAS */}
      {tab === 'products' && overview && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={openNewProduct}
              className="inline-flex items-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-zinc-800"
            >
              <Plus className="h-4 w-4" /> Adicionar Novo Produto
            </button>

            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Nova categoria..."
                className="rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-xs"
              />
              <button type="submit" className="rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-xs font-bold hover:bg-zinc-50">
                + Categoria
              </button>
            </form>
          </div>

          {showProdForm && (
            <form onSubmit={handleSaveProduct} className="rounded-2xl border border-zinc-300 bg-white p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">
                  {editingProdId ? 'Editar Produto' : 'Cadastrar Novo Produto'}
                </h3>
                <button type="button" onClick={() => setShowProdForm(false)} className="text-xs text-zinc-500 hover:text-zinc-900">
                  Cancelar
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  required
                  value={prodForm.name}
                  onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                  placeholder="Nome do produto *"
                  className="sm:col-span-2 rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  value={prodForm.sku}
                  onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                  placeholder="SKU (ex: OQDI-01)"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  value={prodForm.brand}
                  onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })}
                  placeholder="Marca (ex: Lego, Multilaser)"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <select
                  value={prodForm.category_slug}
                  onChange={(e) => setProdForm({ ...prodForm, category_slug: e.target.value })}
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                >
                  {(overview.categories || []).map((c) => (
                    <option key={c.slug} value={c.slug}>{c.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  value={prodForm.stock}
                  onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })}
                  placeholder="Estoque inicial"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  value={prodForm.price}
                  onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })}
                  placeholder="Preço de Venda R$ (ex: 199.90) *"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  value={prodForm.original_price}
                  onChange={(e) => setProdForm({ ...prodForm, original_price: e.target.value })}
                  placeholder="Preço 'De' riscado R$ (opcional)"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  value={prodForm.cost}
                  onChange={(e) => setProdForm({ ...prodForm, cost: e.target.value })}
                  placeholder="Custo unitário R$ (para DRE)"
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <input
                  value={prodForm.image_url}
                  onChange={(e) => setProdForm({ ...prodForm, image_url: e.target.value })}
                  placeholder="URL da foto principal (https://... ou /media/...)"
                  className="sm:col-span-2 rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
                <label className="flex items-center gap-2 text-xs font-semibold px-2">
                  <input
                    type="checkbox"
                    checked={prodForm.featured}
                    onChange={(e) => setProdForm({ ...prodForm, featured: e.target.checked })}
                  />
                  Destacar nos Slides do Topo
                </label>
                <textarea
                  rows={2}
                  value={prodForm.short_description}
                  onChange={(e) => setProdForm({ ...prodForm, short_description: e.target.value })}
                  placeholder="Descrição resumida do produto..."
                  className="sm:col-span-3 rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <button type="submit" className="rounded-xl bg-zinc-900 px-5 py-2 text-xs font-bold text-white hover:bg-zinc-800">
                {editingProdId ? 'Salvar Alterações' : 'Cadastrar Produto'}
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
                <tr>
                  <th className="p-3">Produto</th>
                  <th className="p-3">SKU</th>
                  <th className="p-3">Venda</th>
                  <th className="p-3">Custo</th>
                  <th className="p-3">Estoque</th>
                  <th className="p-3">Slide</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {overview.products.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 flex items-center gap-2.5">
                      <img src={p.image_url || '/media/brand/logo-icon.jpg'} alt="" className="h-9 w-9 rounded border border-zinc-200 object-contain" />
                      <span className="font-semibold text-zinc-900 line-clamp-1 max-w-[230px]">{p.name}</span>
                    </td>
                    <td className="p-3 font-mono text-zinc-500">{p.sku}</td>
                    <td className="p-3 font-bold">{formatCurrency(p.price_cents)}</td>
                    <td className="p-3 text-zinc-500">{p.cost_cents ? formatCurrency(p.cost_cents) : '—'}</td>
                    <td className="p-3 font-bold">{p.stock}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => handleToggleProduct(p, 'featured')}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          p.featured ? 'bg-amber-100 text-amber-800' : 'bg-zinc-100 text-zinc-500'
                        }`}
                      >
                        {p.featured ? 'Destaque' : 'Normal'}
                      </button>
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => handleToggleProduct(p, 'active')}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          p.active ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-200 text-zinc-600'
                        }`}
                      >
                        {p.active ? 'Ativo' : 'Oculto'}
                      </button>
                    </td>
                    <td className="p-3 space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditProduct(p)}
                        className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-100"
                      >
                        <Edit3 className="h-3 w-3" /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA ESTOQUE */}
      {tab === 'inventory' && overview && finance && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Valor do Estoque (a Custo)</div>
              <div className="mt-1 font-mono-tech text-xl font-bold">{formatCurrency(finance.stockValuation.total_cost_cents)}</div>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Valor Potencial de Venda</div>
              <div className="mt-1 font-mono-tech text-xl font-bold text-emerald-700">{formatCurrency(finance.stockValuation.total_sale_cents)}</div>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="flex items-center gap-1.5 text-xs text-amber-700 font-semibold">
                <AlertTriangle className="h-4 w-4" /> Estoque Baixo (&le; 5 un.)
              </div>
              <div className="mt-1 font-mono-tech text-xl font-bold">{finance.stockValuation.low_stock_count} produtos</div>
            </div>
          </div>

          <form onSubmit={handleInventoryMove} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Movimentar Estoque</h3>
            <div className="grid gap-3 sm:grid-cols-5">
              <select
                value={invForm.productId}
                onChange={(e) => setInvForm({ ...invForm, productId: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              >
                {overview.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Atual: {p.stock})
                  </option>
                ))}
              </select>
              <select
                value={invForm.type}
                onChange={(e) => setInvForm({ ...invForm, type: e.target.value })}
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              >
                <option value="entrada">Entrada (+)</option>
                <option value="saida">Saída (-)</option>
                <option value="ajuste">Ajuste Exato (=)</option>
              </select>
              <input
                type="number"
                min="1"
                required
                value={invForm.quantity}
                onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })}
                placeholder="Qtd"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <input
                value={invForm.unitCost}
                onChange={(e) => setInvForm({ ...invForm, unitCost: e.target.value })}
                placeholder="Custo unit. R$ (opc.)"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <input
                value={invForm.reason}
                onChange={(e) => setInvForm({ ...invForm, reason: e.target.value })}
                placeholder="Motivo (ex: Compra fornecedor, avaria...)"
                className="sm:col-span-4 rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <button type="submit" className="rounded-xl bg-zinc-900 py-2 text-xs font-bold text-white hover:bg-zinc-800">
                Registrar
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
                <tr>
                  <th className="p-3">Data</th>
                  <th className="p-3">Produto</th>
                  <th className="p-3">Tipo</th>
                  <th className="p-3">Qtd</th>
                  <th className="p-3">Motivo</th>
                  <th className="p-3">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {finance.movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-zinc-500">Nenhuma movimentação registrada ainda.</td>
                  </tr>
                ) : (
                  finance.movements.map((m) => (
                    <tr key={m.id}>
                      <td className="p-3 text-zinc-500">{new Date(m.created_at).toLocaleString('pt-BR')}</td>
                      <td className="p-3 font-semibold">{m.product_name}</td>
                      <td className="p-3">
                        <span className={`rounded-full px-2 py-0.5 font-bold uppercase text-[10px] ${
                          m.type === 'entrada' ? 'bg-emerald-100 text-emerald-800' : m.type === 'saida' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {m.type}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-bold">{m.quantity}</td>
                      <td className="p-3">{m.reason}</td>
                      <td className="p-3 text-zinc-500">{m.user_name}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA CONTABILIDADE & DRE */}
      {tab === 'finance' && finance && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-extrabold">Demonstrativo de Resultado (DRE Gerencial)</h3>
            <a
              href="/api/admin/finance/export.csv"
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 py-1.5 text-xs font-bold hover:bg-zinc-50"
            >
              <Download className="h-3.5 w-3.5" /> Exportar CSV Contabilidade
            </a>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Receita Bruta Total</div>
              <div className="mt-1 font-mono-tech text-xl font-bold text-emerald-700">
                {formatCurrency(finance.dre.gross_revenue_cents)}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">CMV (Custo Produtos)</div>
              <div className="mt-1 font-mono-tech text-xl font-bold text-zinc-700">
                {formatCurrency(finance.dre.cmv_cents)}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Despesas Operacionais</div>
              <div className="mt-1 font-mono-tech text-xl font-bold text-red-600">
                {formatCurrency(finance.dre.expenses_cents)}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Lucro Líquido</div>
              <div className={`mt-1 font-mono-tech text-xl font-bold ${finance.dre.net_profit_cents >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {formatCurrency(finance.dre.net_profit_cents)}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Margem Líquida</div>
              <div className="mt-1 font-mono-tech text-xl font-bold">{finance.dre.margin_percent}%</div>
            </div>
          </div>

          <form onSubmit={handleAddTransaction} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <DollarSign className="h-4 w-4" /> Novo Lançamento Contábil
            </div>
            <div className="grid gap-3 sm:grid-cols-6">
              <select
                value={txForm.type}
                onChange={(e) => setTxForm({ ...txForm, type: e.target.value })}
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              >
                <option value="despesa">Despesa (-)</option>
                <option value="receita">Receita (+)</option>
              </select>
              <select
                value={txForm.category}
                onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              >
                <option value="Fornecedores">Fornecedores</option>
                <option value="Frete & Logística">Frete & Logística</option>
                <option value="Marketing">Marketing / Tráfego</option>
                <option value="Impostos">Impostos / Taxas</option>
                <option value="Infraestrutura">Infraestrutura / Sistemas</option>
                <option value="Vendas Balcão">Vendas Balcão / Outros</option>
              </select>
              <input
                required
                value={txForm.description}
                onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
                placeholder="Descrição do lançamento *"
                className="sm:col-span-2 rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <input
                required
                value={txForm.amount}
                onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                placeholder="Valor R$ (ex: 150.00) *"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <button type="submit" className="rounded-xl bg-zinc-900 py-2 text-xs font-bold text-white hover:bg-zinc-800">
                Lançar
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
                <tr>
                  <th className="p-3">Data</th>
                  <th className="p-3">Tipo</th>
                  <th className="p-3">Categoria</th>
                  <th className="p-3">Descrição</th>
                  <th className="p-3">Valor</th>
                  <th className="p-3">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {finance.transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-zinc-500">Nenhum lançamento manual registrado.</td>
                  </tr>
                ) : (
                  finance.transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="p-3 text-zinc-500">{new Date(t.occurred_at).toLocaleDateString('pt-BR')}</td>
                      <td className="p-3">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          t.type === 'receita' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                        }`}>
                          {t.type}
                        </span>
                      </td>
                      <td className="p-3">{t.category}</td>
                      <td className="p-3 font-semibold">{t.description}</td>
                      <td className="p-3 font-mono font-bold">{formatCurrency(t.amount_cents)}</td>
                      <td className="p-3">
                        <button type="button" onClick={() => handleDeleteTransaction(t.id)} className="text-red-600 hover:underline">
                          Remover
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA VENDAS & RANKING */}
      {tab === 'orders' && overview && finance && (
        <div className="space-y-6">
          {/* Ranking de Produtos Mais Vendidos */}
          <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
            <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-zinc-900">Ranking de Produtos Mais Vendidos</h3>
              <span className="text-xs text-zinc-500">Ordenado por unidades vendidas</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
                  <tr>
                    <th className="p-3">#</th>
                    <th className="p-3">Produto</th>
                    <th className="p-3">SKU</th>
                    <th className="p-3">Unidades</th>
                    <th className="p-3">Pedidos</th>
                    <th className="p-3">Faturamento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {(finance.productRanking || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-zinc-500">
                        Nenhuma venda registrada ainda para gerar o ranking.
                      </td>
                    </tr>
                  ) : (
                    finance.productRanking.map((r, idx) => (
                      <tr key={`${r.product_id}-${idx}`}>
                        <td className="p-3 font-mono font-extrabold text-zinc-900">#{idx + 1}</td>
                        <td className="p-3 flex items-center gap-2.5">
                          <img src={r.image_url || '/media/brand/logo-icon.jpg'} alt="" className="h-8 w-8 rounded border border-zinc-200 object-contain" />
                          <span className="font-semibold text-zinc-900">{r.name}</span>
                        </td>
                        <td className="p-3 font-mono text-zinc-500">{r.sku}</td>
                        <td className="p-3 font-mono font-bold text-emerald-700">{r.units_sold} un.</td>
                        <td className="p-3">{r.orders_count}</td>
                        <td className="p-3 font-mono font-bold">{formatCurrency(r.revenue_cents)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Histórico Detalhado de Vendas */}
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-3">
              <h3 className="text-sm font-extrabold text-zinc-900">Histórico Detalhado de Vendas</h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
                <tr>
                  <th className="p-3">Data / Código</th>
                  <th className="p-3">Cliente</th>
                  <th className="p-3">Itens Comprados</th>
                  <th className="p-3">Pagamento</th>
                  <th className="p-3">Total</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Atualizar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {overview.orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-zinc-500">
                      Nenhum pedido registrado ainda. Faça uma simulação na sacola!
                    </td>
                  </tr>
                ) : (
                  overview.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="p-3">
                        <div className="font-mono font-bold">{o.order_code}</div>
                        <div className="text-[10px] text-zinc-500">{new Date(o.created_at).toLocaleString('pt-BR')}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold">{o.customer_name}</div>
                        <div className="text-[10px] text-zinc-500">{o.customer_email}</div>
                      </td>
                      <td className="p-3 max-w-[240px]">
                        {(o.items || []).map((it) => (
                          <div key={it.id} className="truncate text-[11px] text-zinc-700">
                            {it.quantity}x {it.name}
                          </div>
                        ))}
                      </td>
                      <td className="p-3">{o.payment_method}</td>
                      <td className="p-3 font-mono font-bold">{formatCurrency(o.total_cents)}</td>
                      <td className="p-3">
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-900">
                          {o.order_status}
                        </span>
                        {o.tracking_code && <div className="text-[10px] text-zinc-500 mt-0.5">Rastreio: {o.tracking_code}</div>}
                      </td>
                      <td className="p-3 space-x-1 whitespace-nowrap">
                        <button type="button" onClick={() => handleOrderStatus(o.id, 'pago_simulado')} className="rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-100">
                          Pago
                        </button>
                        <button type="button" onClick={() => handleOrderStatus(o.id, 'separando')} className="rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-100">
                          Separando
                        </button>
                        <button type="button" onClick={() => handleOrderStatus(o.id, 'enviado')} className="rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-100">
                          Enviado
                        </button>
                        <button type="button" onClick={() => handleOrderStatus(o.id, 'cancelado')} className="rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50">
                          Cancelar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA CONTAS & CLIENTES */}
      {tab === 'accounts' && overview && finance && (
        <div className="space-y-6">
          {/* Criar nova conta */}
          <form onSubmit={handleCreateUser} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Criar Nova Conta (Equipe ou Cliente)</h3>
            <div className="grid gap-3 sm:grid-cols-5">
              <input
                required
                value={userForm.name}
                onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                placeholder="Nome completo *"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <input
                required
                type="email"
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                placeholder="E-mail *"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <input
                value={userForm.phone}
                onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                placeholder="WhatsApp"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <select
                value={userForm.role}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              >
                <option value="operador">Operador</option>
                <option value="admin">Administrador</option>
                <option value="cliente">Cliente</option>
              </select>
              <input
                required
                type="password"
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                placeholder="Senha forte (8+ chars, A-z, 0-9, !@#)"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
            </div>
            {userFormError && <p className="text-xs font-semibold text-red-600">{userFormError}</p>}
            <button type="submit" className="rounded-xl bg-zinc-900 px-5 py-2 text-xs font-bold text-white hover:bg-zinc-800">
              Criar Conta
            </button>
          </form>

          {/* Controle de Contas Feitas */}
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-3">
              <h3 className="text-sm font-extrabold text-zinc-900">Contas Cadastradas ({(overview.users || []).length})</h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
                <tr>
                  <th className="p-3">Nome</th>
                  <th className="p-3">E-mail</th>
                  <th className="p-3">WhatsApp</th>
                  <th className="p-3">Perfil</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Criada em</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {(overview.users || []).map((u) => (
                  <tr key={u.id}>
                    <td className="p-3 font-semibold">{u.name}</td>
                    <td className="p-3">{u.email}</td>
                    <td className="p-3">{u.phone || '—'}</td>
                    <td className="p-3">
                      <select
                        value={u.role}
                        onChange={(e) => handleChangeUserRole(u.id, e.target.value)}
                        className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs font-semibold"
                      >
                        <option value="admin">admin</option>
                        <option value="operador">operador</option>
                        <option value="cliente">cliente</option>
                      </select>
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => handleToggleUserActive(u.id)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          u.active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {u.active ? 'Ativa' : 'Bloqueada'}
                      </button>
                    </td>
                    <td className="p-3 text-zinc-500">{new Date(u.created_at).toLocaleDateString('pt-BR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Compras dos Clientes */}
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white">
            <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-3">
              <h3 className="text-sm font-extrabold text-zinc-900">Compras por Cliente</h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
                <tr>
                  <th className="p-3">Cliente</th>
                  <th className="p-3">E-mail</th>
                  <th className="p-3">WhatsApp</th>
                  <th className="p-3">Pedidos</th>
                  <th className="p-3">Total Gasto</th>
                  <th className="p-3">Última Compra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {(finance.customerPurchases || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-zinc-500">
                      Nenhum cliente realizou compras ainda.
                    </td>
                  </tr>
                ) : (
                  finance.customerPurchases.map((c) => (
                    <tr key={c.customer_email}>
                      <td className="p-3 font-semibold">{c.customer_name}</td>
                      <td className="p-3">{c.customer_email}</td>
                      <td className="p-3">{c.customer_phone || '—'}</td>
                      <td className="p-3 font-mono font-bold">{c.orders_count}</td>
                      <td className="p-3 font-mono font-bold text-emerald-700">{formatCurrency(c.total_spent_cents)}</td>
                      <td className="p-3 text-zinc-500">{new Date(c.last_order_at).toLocaleString('pt-BR')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA CHAT UNIFICADO */}
      {tab === 'chat' && (
        <div className="grid gap-4 md:grid-cols-12">
          <div className="md:col-span-4 rounded-2xl border border-zinc-200 bg-white overflow-hidden">
            <div className="border-b border-zinc-200 bg-zinc-50 p-3 text-xs font-bold text-zinc-700">
              Conversas ({contacts.length})
            </div>
            <div className="divide-y divide-zinc-100 max-h-[480px] overflow-y-auto">
              {contacts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openConversation(c)}
                  className={`w-full p-3 text-left hover:bg-zinc-50 ${selectedContact?.id === c.id ? 'bg-zinc-100' : ''}`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-zinc-900">
                    <span>{c.display_name}</span>
                    <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] uppercase">{c.last_channel}</span>
                  </div>
                  <div className="text-[11px] font-mono text-zinc-500">
                    {c.contact_code} {c.ig_username ? `· @${c.ig_username}` : ''}
                  </div>
                  <div className="mt-1 truncate text-xs text-zinc-600">{c.last_message}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-8 rounded-2xl border border-zinc-200 bg-white flex flex-col h-[530px]">
            {!selectedContact ? (
              <div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
                Selecione uma conversa ao lado para visualizar o histórico unificado.
              </div>
            ) : (
              <>
                <div className="border-b border-zinc-200 p-3.5 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold">{selectedContact.display_name}</div>
                    <div className="text-[11px] text-zinc-500">
                      Código {selectedContact.contact_code}
                      {selectedContact.ig_user_id ? ' · Vinculado ao Instagram' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleBot}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                      selectedContact.bot_paused ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {selectedContact.bot_paused ? (
                      <><PlayCircle className="h-3.5 w-3.5" /> Retomar Bot</>
                    ) : (
                      <><PauseCircle className="h-3.5 w-3.5" /> Assumir Humano</>
                    )}
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-zinc-50">
                  {convMessages.map((m) => (
                    <div key={m.id} className={`flex flex-col ${m.direction === 'in' ? 'items-start' : 'items-end'}`}>
                      <span className="text-[10px] text-zinc-400 mb-0.5">
                        {m.sender_name} · [{m.channel}]
                      </span>
                      <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs whitespace-pre-line ${
                        m.direction === 'in' ? 'bg-white border border-zinc-200 text-zinc-900' : 'bg-zinc-900 text-white'
                      }`}>
                        {m.body}
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSendReply} className="border-t border-zinc-200 p-3 flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Enviar resposta manual..."
                    className="flex-1 rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                  />
                  <button type="submit" className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-bold text-white">
                    Enviar
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* ABA CUPONS & CONFIGURAÇÕES */}
      {tab === 'settings' && overview && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <Tag className="h-4 w-4" /> Cupons de Desconto
            </div>
            <form onSubmit={handleAddCoupon} className="grid grid-cols-2 gap-2">
              <input
                required
                value={couponForm.code}
                onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })}
                placeholder="CÓDIGO (ex: NATAL15)"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs uppercase"
              />
              <select
                value={couponForm.discount_type}
                onChange={(e) => setCouponForm({ ...couponForm, discount_type: e.target.value })}
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              >
                <option value="percent">Porcentagem (%)</option>
                <option value="fixed">Valor Fixo (R$)</option>
              </select>
              <input
                required
                value={couponForm.discount_value}
                onChange={(e) => setCouponForm({ ...couponForm, discount_value: e.target.value })}
                placeholder="Desconto (ex: 15)"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <input
                value={couponForm.min_order}
                onChange={(e) => setCouponForm({ ...couponForm, min_order: e.target.value })}
                placeholder="Pedido mínimo R$"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <button type="submit" className="col-span-2 rounded-xl bg-zinc-900 py-2 text-xs font-bold text-white">
                Salvar Cupom
              </button>
            </form>
            <div className="divide-y divide-zinc-100 text-xs">
              {(overview.coupons || []).map((c) => (
                <div key={c.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-mono font-bold text-zinc-900">{c.code}</span>
                    <span className="ml-2 text-zinc-500">
                      {c.discount_type === 'percent' ? `${c.discount_value}%` : formatCurrency(c.discount_value)}
                    </span>
                  </div>
                  <button type="button" onClick={() => handleDeleteCoupon(c.id)} className="text-red-600 hover:underline">
                    Remover
                  </button>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <Settings className="h-4 w-4" /> Configurações da Loja
            </div>
            <input
              value={settingsForm.store_name}
              onChange={(e) => setSettingsForm({ ...settingsForm, store_name: e.target.value })}
              placeholder="Nome da loja"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
            <input
              value={settingsForm.store_tagline}
              onChange={(e) => setSettingsForm({ ...settingsForm, store_tagline: e.target.value })}
              placeholder="Subtítulo / Slogan"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={settingsForm.whatsapp_number}
                onChange={(e) => setSettingsForm({ ...settingsForm, whatsapp_number: e.target.value })}
                placeholder="WhatsApp (5581...)"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
              <input
                value={settingsForm.instagram_handle}
                onChange={(e) => setSettingsForm({ ...settingsForm, instagram_handle: e.target.value })}
                placeholder="@ Instagram"
                className="rounded-xl border border-zinc-300 px-3 py-2 text-xs"
              />
            </div>
            <input
              value={settingsForm.free_shipping_min}
              onChange={(e) => setSettingsForm({ ...settingsForm, free_shipping_min: e.target.value })}
              placeholder="Frete grátis acima de R$"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
            <button type="submit" className="w-full rounded-xl bg-zinc-900 py-2.5 text-xs font-bold text-white">
              Salvar Configurações
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

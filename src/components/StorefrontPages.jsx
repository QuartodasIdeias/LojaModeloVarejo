import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  MessageCircle,
  ShoppingBag,
  Truck
} from 'lucide-react';
import { apiRequest, formatCurrency, whatsappDemoUrl } from '../lib/api.js';

function HeroProductSlider({ slides = [], onNavigate, onAddToCart }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 5200);
    return () => clearInterval(timer);
  }, [slides.length, paused]);

  if (!slides.length) return null;
  const current = slides[index % slides.length];
  const hasDiscount = current.original_price_cents > current.price_cents;
  const discountPct = hasDiscount
    ? Math.round(((current.original_price_cents - current.price_cents) / current.original_price_cents) * 100)
    : 0;

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden rounded-3xl border border-white/20 bg-zinc-900/55 backdrop-blur-md text-zinc-100 shadow-2xl"
    >
      <div className="relative z-10 grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:p-12">
        {/* Coluna Texto */}
        <div className="space-y-5 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tech inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-200">
              <Heart className="h-3 w-3 text-rose-400" />
              01 — Para Presentear Quem Você Ama
            </span>
            {hasDiscount && (
              <span className="font-mono-tech rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-zinc-950">
                -{discountPct}% OFF
              </span>
            )}
          </div>

          <h1 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.85rem] lg:leading-[1.1]">
            {current.name}
          </h1>

          {current.short_description && (
            <p className="line-clamp-2 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
              {current.short_description}
            </p>
          )}

          <div className="flex items-baseline gap-3 pt-1">
            {hasDiscount && (
              <span className="font-mono-tech text-sm text-zinc-400 line-through">
                {formatCurrency(current.original_price_cents)}
              </span>
            )}
            <span className="font-mono-tech text-3xl font-semibold text-white sm:text-4xl">
              {formatCurrency(current.price_cents)}
            </span>
            <span className="text-xs font-medium text-emerald-400">
              • {current.stock} un. disponíveis
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onAddToCart(current, 1)}
              className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-6 py-3 text-sm font-bold text-zinc-950 shadow-lg hover:bg-white hover:scale-[1.03] active:scale-[0.98] transition"
            >
              <ShoppingBag className="h-4 w-4" />
              Adicionar à Sacola
            </button>
            <button
              type="button"
              onClick={() => onNavigate(`/produto/${current.slug}`)}
              className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-zinc-950/45 px-6 py-3 text-sm font-semibold text-zinc-100 backdrop-blur hover:bg-zinc-950/75 transition"
            >
              Ver Detalhes
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Coluna Imagem Showcase */}
        <div className="lg:col-span-5">
          <div className="group relative mx-auto max-w-sm">
            <div className="absolute -inset-2 rounded-3xl bg-gradient-to-tr from-white/25 via-zinc-400/15 to-transparent blur-xl opacity-75 transition duration-500 group-hover:opacity-100" />
            <button
              type="button"
              onClick={() => onNavigate(`/produto/${current.slug}`)}
              className="stitched-card relative block w-full overflow-hidden rounded-2xl bg-zinc-100 p-5 shadow-2xl transition duration-500 group-hover:-translate-y-1.5 group-hover:scale-[1.02]"
            >
              <div className="aspect-square overflow-hidden rounded-xl bg-zinc-50">
                <img
                  src={current.image_url || '/media/brand/logo-icon.jpg'}
                  alt={current.name}
                  className="h-full w-full object-contain p-3 transition duration-700 group-hover:scale-110"
                />
              </div>
              <div className="mt-3 flex items-center justify-between font-mono-tech text-[11px] font-medium text-zinc-500">
                <span>SKU: {current.sku}</span>
                <span className="inline-flex items-center gap-1 text-zinc-900 font-bold">
                  <Eye className="h-3.5 w-3.5" /> Explorar
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Controles e miniaturas */}
      {slides.length > 1 && (
        <div className="relative z-10 flex items-center justify-between border-t border-white/15 bg-zinc-950/55 px-6 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2 overflow-x-auto py-0.5">
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setIndex(i)}
                className={`flex items-center gap-2 rounded-full px-2.5 py-1 text-xs transition shrink-0 ${
                  i === index
                    ? 'bg-zinc-100 text-zinc-950 font-bold shadow'
                    : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                }`}
              >
                <img src={s.image_url} alt="" className="h-5 w-5 rounded-full bg-zinc-50 object-contain p-0.5" />
                <span className="hidden sm:inline max-w-[120px] truncate">{s.name}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 ml-3">
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev - 1 + slides.length) % slides.length)}
              className="rounded-full border border-white/20 bg-zinc-900/60 p-1.5 text-zinc-100 hover:bg-zinc-700 transition"
              aria-label="Slide anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev + 1) % slides.length)}
              className="rounded-full border border-white/20 bg-zinc-900/60 p-1.5 text-zinc-100 hover:bg-zinc-700 transition"
              aria-label="Próximo slide"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function HomeAndCatalogPage({
  categories,
  featuredProducts = [],
  products,
  loading,
  activeCategory,
  sort,
  onSortChange,
  onNavigate,
  onAddToCart,
  searchQuery
}) {
  const heroSlides = featuredProducts.length > 0 ? featuredProducts.slice(0, 6) : products.slice(0, 6);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 space-y-12">
      {/* Painel de Slides de Produtos no Topo */}
      {activeCategory === 'todos' && !searchQuery && (
        <HeroProductSlider
          slides={heroSlides}
          onNavigate={onNavigate}
          onAddToCart={onAddToCart}
        />
      )}

      {/* Seção Catálogo em branco acinzentado translúcido sobre o fundo animado */}
      <section
        id="catalogo"
        className="rounded-3xl border border-white/30 bg-zinc-100/92 backdrop-blur-md p-5 sm:p-8 shadow-2xl space-y-6 text-zinc-900"
      >
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300/70 pb-4">
          <div>
            <div className="font-mono-tech text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
              02 — Vitrine Selecionada
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 mt-1">
              {activeCategory === 'todos'
                ? 'Presentes & Destaques'
                : categories.find((c) => c.slug === activeCategory)?.name || 'Categoria'}
            </h2>
            <p className="text-xs text-zinc-600 mt-1">
              {products.length} {products.length === 1 ? 'item disponível' : 'itens disponíveis'} · Cupom ativo:{' '}
              <span className="font-mono-tech rounded bg-zinc-900 px-1.5 py-0.5 font-bold text-zinc-100">MODELO10</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={sort}
              onChange={(e) => onSortChange(e.target.value)}
              className="rounded-full border border-zinc-300 bg-zinc-50 px-4 py-2 text-xs font-semibold text-zinc-800 focus:border-zinc-900 focus:outline-none"
            >
              <option value="featured">Mais relevantes</option>
              <option value="price_asc">Menor preço</option>
              <option value="price_desc">Maior preço</option>
              <option value="newest">Novidades</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-84 animate-pulse rounded-2xl bg-zinc-300/60" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-14 text-center">
            <p className="text-sm text-zinc-600">Nenhum produto encontrado para esta busca.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((prod) => {
              const hasDiscount = prod.original_price_cents > prod.price_cents;
              const discountPct = hasDiscount
                ? Math.round(((prod.original_price_cents - prod.price_cents) / prod.original_price_cents) * 100)
                : 0;
              return (
                <article
                  key={prod.id}
                  className="group stitched-card product-card-glow flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-300/80 bg-zinc-50/95"
                >
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/produto/${prod.slug}`)}
                      className="block w-full text-left"
                    >
                      <div className="relative aspect-[10/9] overflow-hidden bg-zinc-100">
                        {/* Imagem principal */}
                        <img
                          src={prod.image_url || '/media/brand/logo-icon.jpg'}
                          alt={prod.name}
                          loading="lazy"
                          className={`h-full w-full object-contain p-4 transition duration-700 ease-out ${
                            prod.hover_image_url
                              ? 'group-hover:opacity-0 group-hover:scale-105'
                              : 'group-hover:scale-110'
                          }`}
                        />
                        {/* Segunda imagem ao passar o mouse */}
                        {prod.hover_image_url && (
                          <img
                            src={prod.hover_image_url}
                            alt=""
                            loading="lazy"
                            className="absolute inset-0 h-full w-full object-contain p-4 opacity-0 scale-95 transition duration-700 ease-out group-hover:opacity-100 group-hover:scale-110"
                          />
                        )}

                        {hasDiscount && (
                          <span className="font-mono-tech absolute left-3 top-3 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white shadow">
                            -{discountPct}%
                          </span>
                        )}
                      </div>

                      <div className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-wider text-zinc-500">
                          <span>{prod.brand || prod.category_slug}</span>
                          {prod.hover_image_url && (
                            <span className="text-zinc-700 opacity-0 group-hover:opacity-100 transition">
                              + fotos
                            </span>
                          )}
                        </div>
                        <h3 className="font-display line-clamp-2 text-base font-semibold text-zinc-900 min-h-[2.75rem] leading-snug">
                          {prod.name}
                        </h3>
                        <div className="pt-1">
                          {hasDiscount && (
                            <div className="font-mono-tech text-xs text-zinc-400 line-through">
                              {formatCurrency(prod.original_price_cents)}
                            </div>
                          )}
                          <div className="font-mono-tech text-lg font-semibold text-zinc-900">
                            {formatCurrency(prod.price_cents)}
                          </div>
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="px-4 pb-4">
                    <button
                      type="button"
                      onClick={() => onAddToCart(prod, 1)}
                      className="w-full rounded-xl bg-zinc-900 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-100 transition duration-300 hover:bg-zinc-700 active:scale-[0.98]"
                    >
                      Adicionar à Sacola
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export function ProductDetailPage({ slug, onNavigate, onAddToCart }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeImg, setActiveImg] = useState('');
  const [qty, setQty] = useState(1);
  const [cep, setCep] = useState('');
  const [quotes, setQuotes] = useState([]);
  const [cepError, setCepError] = useState('');

  useEffect(() => {
    setLoading(true);
    setQuotes([]);
    setCepError('');
    apiRequest(`/api/products/${encodeURIComponent(slug)}`)
      .then((res) => {
        setData(res);
        setActiveImg(res.images?.[0]?.url || '/media/brand/logo-icon.jpg');
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [slug]);

  async function handleCalcShipping(e) {
    e.preventDefault();
    setCepError('');
    try {
      const res = await apiRequest('/api/shipping/quote', {
        method: 'POST',
        body: JSON.stringify({ cep, subtotalCents: (data?.product?.price_cents || 0) * qty })
      });
      setQuotes(res.quotes || []);
    } catch (err) {
      setCepError(err.message);
    }
  }

  if (loading) {
    return <div className="mx-auto max-w-6xl p-8 text-center text-sm text-zinc-200">Carregando produto...</div>;
  }
  if (!data?.product) {
    return (
      <div className="mx-auto max-w-3xl p-10 text-center space-y-4">
        <p className="text-lg font-bold text-zinc-100">Produto não encontrado.</p>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="rounded-full bg-zinc-100 px-5 py-2 text-sm font-semibold text-zinc-900"
        >
          Voltar para a loja
        </button>
      </div>
    );
  }

  const { product, images, related } = data;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-8 text-zinc-900">
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900/75 px-4 py-1.5 text-xs font-semibold text-zinc-100 backdrop-blur hover:bg-zinc-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Voltar ao catálogo
      </button>

      <div className="grid gap-8 rounded-3xl border border-white/30 bg-zinc-100/95 backdrop-blur-md p-6 md:grid-cols-12 shadow-2xl">
        {/* Galeria */}
        <div className="space-y-3 md:col-span-6">
          <div className="group aspect-square overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50">
            <img
              src={activeImg}
              alt={product.name}
              className="h-full w-full object-contain p-4 transition duration-500 group-hover:scale-110"
            />
          </div>
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImg(img.url)}
                  className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-zinc-50 p-1 transition hover:scale-105 ${
                    activeImg === img.url ? 'border-zinc-900' : 'border-zinc-200'
                  }`}
                >
                  <img src={img.url} alt="" className="h-full w-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Informações */}
        <div className="space-y-5 md:col-span-6">
          <div>
            <div className="font-mono-tech flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <span>{product.category_name || product.category_slug}</span>
              <span>•</span>
              <span>SKU: {product.sku}</span>
            </div>
            <h1 className="font-display mt-1 text-2xl sm:text-3xl font-bold text-zinc-900">{product.name}</h1>
          </div>

          <div className="space-y-1">
            {product.original_price_cents > product.price_cents && (
              <div className="font-mono-tech text-sm text-zinc-400 line-through">
                De {formatCurrency(product.original_price_cents)}
              </div>
            )}
            <div className="font-mono-tech text-3xl font-bold text-zinc-900">
              {formatCurrency(product.price_cents)}
            </div>
            <div className="text-xs text-emerald-700 font-semibold">
              Em estoque: {product.stock} unidades disponíveis
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-xl border border-zinc-300 bg-zinc-50">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="px-3.5 py-2.5 text-sm font-bold"
              >
                -
              </button>
              <span className="px-3 text-sm font-bold">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(20, q + 1))}
                className="px-3.5 py-2.5 text-sm font-bold"
              >
                +
              </button>
            </div>
            <button
              type="button"
              onClick={() => onAddToCart({ ...product, image_url: activeImg }, qty, true)}
              className="flex-1 rounded-xl bg-zinc-900 py-3.5 text-sm font-bold uppercase tracking-wider text-zinc-100 hover:bg-zinc-700 transition"
            >
              Adicionar à Sacola
            </button>
          </div>

          {/* Frete demo */}
          <form onSubmit={handleCalcShipping} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-900">
              <Truck className="h-4 w-4 text-zinc-600" />
              Calcular Frete e Prazo
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={cep}
                onChange={(e) => setCep(e.target.value)}
                placeholder="Digite seu CEP (ex: 53401-000)"
                className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
              />
              <button type="submit" className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-bold text-zinc-100 hover:bg-zinc-700">
                Calcular
              </button>
            </div>
            {cepError && <p className="text-xs text-red-600">{cepError}</p>}
            {quotes.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {quotes.map((q) => (
                  <div key={q.id} className="flex items-center justify-between text-xs text-zinc-800">
                    <span>
                      <strong>{q.name}</strong> ({q.days})
                    </span>
                    <span className="font-mono-tech font-bold">{q.price_cents === 0 ? 'Grátis' : formatCurrency(q.price_cents)}</span>
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Descrição */}
      {product.description_html && (
        <div className="rounded-3xl border border-white/30 bg-zinc-100/95 backdrop-blur-md p-6 shadow-xl">
          <h2 className="font-display text-xl font-bold text-zinc-900 mb-4">Descrição do Produto</h2>
          <div
            className="product-description text-sm"
            dangerouslySetInnerHTML={{ __html: product.description_html }}
          />
        </div>
      )}

      {/* Relacionados */}
      {related?.length > 0 && (
        <section className="rounded-3xl border border-white/30 bg-zinc-100/92 backdrop-blur-md p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-zinc-900">Produtos Relacionados</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {related.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onNavigate(`/produto/${r.slug}`)}
                className="group stitched-card product-card-glow rounded-2xl border border-zinc-300/80 bg-zinc-50 p-3 text-left"
              >
                <div className="aspect-square bg-zinc-100 rounded-xl mb-2 overflow-hidden">
                  <img
                    src={r.image_url}
                    alt={r.name}
                    className="h-full w-full object-contain p-2 transition duration-500 group-hover:scale-110"
                  />
                </div>
                <div className="font-display line-clamp-2 text-sm font-semibold text-zinc-900">{r.name}</div>
                <div className="font-mono-tech mt-1 text-sm font-bold text-zinc-700">{formatCurrency(r.price_cents)}</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function DemoPaymentNoticePage({ orderCode, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest(`/api/orders/demo/${encodeURIComponent(orderCode)}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [orderCode]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="rounded-3xl border border-white/30 bg-zinc-100/95 backdrop-blur-md p-8 shadow-2xl space-y-6 text-center text-zinc-900">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-800">
          <AlertTriangle className="h-9 w-9" />
        </div>

        <div className="space-y-2">
          <div className="font-mono-tech inline-block rounded-full bg-zinc-900 px-3 py-1 text-xs font-bold uppercase tracking-wider text-zinc-100">
            Aviso de Loja Modelo
          </div>
          <h1 className="font-display text-2xl font-bold text-zinc-900 sm:text-3xl">
            Esta loja é apenas uma demonstração!
          </h1>
          <p className="text-sm text-zinc-600 leading-relaxed">
            O QR Code que você leu (ou o pagamento que você simulou) <strong>não realiza nenhuma cobrança</strong> via Pix, cartão ou boleto. Este ambiente foi criado por <strong>O Quarto das Ideias</strong> para demonstrar uma loja virtual própria integrada com postagens automáticas e atendimento por IA.
          </p>
        </div>

        {!loading && data?.order && (
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-left text-sm space-y-2">
            <div className="flex justify-between">
              <span className="text-zinc-500">Pedido simulado:</span>
              <span className="font-mono-tech font-bold text-zinc-900">{data.order.order_code}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Valor simulado:</span>
              <span className="font-mono-tech font-bold text-zinc-900">{formatCurrency(data.order.total_cents)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Status:</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Fluxo demonstrado com sucesso
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <a
            href={whatsappDemoUrl(`Olá! Testei o QR Code do pedido demonstrativo ${orderCode} na Loja Modelo e quero saber mais sobre o sistema.`)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-800 transition"
          >
            <MessageCircle className="h-4 w-4" />
            Quero uma loja assim (WhatsApp)
          </a>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center justify-center rounded-full border border-zinc-300 px-6 py-3 text-sm font-semibold text-zinc-800 hover:bg-zinc-200 transition"
          >
            Voltar para a Loja
          </button>
        </div>
      </div>
    </div>
  );
}

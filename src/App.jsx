import React, { useEffect, useState } from 'react';
import { InteractiveMotionBackground } from './components/InteractiveMotionBackground.jsx';
import { DemoBannerAndNav } from './components/DemoBannerAndNav.jsx';
import {
  DemoPaymentNoticePage,
  HomeAndCatalogPage,
  ProductDetailPage
} from './components/StorefrontPages.jsx';
import { CartAndCheckoutDrawer } from './components/CartAndCheckoutDrawer.jsx';
import { UnifiedChatWidget } from './components/UnifiedChatWidget.jsx';
import { AdminDashboard } from './components/AdminDashboard.jsx';
import { apiRequest, whatsappDemoUrl } from './lib/api.js';

export function App() {
  const [route, setRoute] = useState(window.location.pathname || '/');
  const [crossToken] = useState(() => new URLSearchParams(window.location.search).get('c') || '');
  const [categories, setCategories] = useState([]);
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sort, setSort] = useState('featured');
  const [cartOpen, setCartOpen] = useState(false);

  const [cart, setCart] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('lojamodelo_cart') || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('lojamodelo_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    apiRequest('/api/public/bootstrap')
      .then((res) => {
        setCategories(res.categories || []);
        setFeaturedProducts(res.featured || []);
      })
      .catch(() => {});
  }, []);

  const activeCategory = route.startsWith('/categoria/')
    ? decodeURIComponent(route.replace('/categoria/', '').split('/')[0])
    : 'todos';

  useEffect(() => {
    if (route === '/' || route.startsWith('/categoria/')) {
      setLoadingProducts(true);
      const params = new URLSearchParams();
      if (activeCategory !== 'todos') params.set('category', activeCategory);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      params.set('sort', sort);
      apiRequest(`/api/products?${params.toString()}`)
        .then((res) => setProducts(res.products || []))
        .finally(() => setLoadingProducts(false));
    }
  }, [route, activeCategory, searchQuery, sort]);

  function navigate(nextPath) {
    if (nextPath !== route) {
      window.history.pushState({}, '', nextPath);
      setRoute(nextPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleAddToCart(product, quantity = 1, openDrawer = true) {
    setCart((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        return prev.map((i) => (i.id === product.id ? { ...i, quantity: i.quantity + quantity } : i));
      }
      return [
        ...prev,
        {
          id: product.id,
          slug: product.slug,
          name: product.name,
          price_cents: product.price_cents,
          image_url: product.image_url,
          quantity
        }
      ];
    });
    if (openDrawer) setCartOpen(true);
  }

  function handleUpdateQty(id, qty) {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.id !== id));
    } else {
      setCart((prev) => prev.map((i) => (i.id === id ? { ...i, quantity: qty } : i)));
    }
  }

  const cartCount = cart.reduce((acc, i) => acc + i.quantity, 0);

  let content = null;
  if (route === '/admin') {
    content = <AdminDashboard onNavigate={navigate} />;
  } else if (route.startsWith('/produto/')) {
    const slug = decodeURIComponent(route.replace('/produto/', '').split('/')[0]);
    content = <ProductDetailPage slug={slug} onNavigate={navigate} onAddToCart={handleAddToCart} />;
  } else if (route.startsWith('/demo/pagamento/')) {
    const orderCode = decodeURIComponent(route.replace('/demo/pagamento/', '').split('/')[0]);
    content = <DemoPaymentNoticePage orderCode={orderCode} onNavigate={navigate} />;
  } else {
    content = (
      <HomeAndCatalogPage
        categories={categories}
        featuredProducts={featuredProducts}
        products={products}
        loading={loadingProducts}
        activeCategory={activeCategory}
        sort={sort}
        onSortChange={setSort}
        onNavigate={navigate}
        onAddToCart={handleAddToCart}
        searchQuery={searchQuery}
      />
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col">
      <InteractiveMotionBackground />

      <DemoBannerAndNav
        categories={categories}
        cartCount={cartCount}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNavigate={navigate}
        onOpenCart={() => setCartOpen(true)}
        activeCategory={activeCategory}
      />

      <main className="flex-1">{content}</main>

      <footer className="mt-16 border-t border-white/15 bg-zinc-950/90 backdrop-blur-md text-zinc-300 py-10 px-4">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="rounded-2xl border border-white/15 bg-zinc-900/80 p-4 text-xs text-zinc-200 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-mono-tech font-bold text-amber-400 uppercase tracking-wider">Aviso de Loja Modelo: </span>
              Esta vitrine é um ambiente demonstrativo criado por <strong>O Quarto das Ideias</strong>. Nenhuma venda é efetivada e os QR Codes gerados exibem apenas este aviso.
            </div>
            <a
              href={whatsappDemoUrl()}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 rounded-full bg-zinc-100 px-4 py-1.5 text-center font-bold text-zinc-950 hover:bg-white transition"
            >
              Quero uma loja assim
            </a>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between text-xs text-zinc-400">
            <div className="flex items-center gap-3">
              <img src="/media/brand/logo-icon.jpg" alt="Loja Modelo" className="h-9 w-9 rounded-lg object-cover border border-white/20" />
              <div>
                <div className="font-display font-bold text-zinc-100 text-sm">LOJA MODELO · O Quarto das Ideias</div>
                <div>Vitrine integrada ao Instagram, Facebook e Chatbot Maria</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href={whatsappDemoUrl()}
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-zinc-100 px-4 py-2 font-bold text-zinc-950 hover:bg-white transition"
              >
                WhatsApp: (81) 7905-0217
              </a>
              <a
                href="https://instagram.com/lojamodelooqdi"
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-white/20 px-4 py-2 font-semibold text-zinc-100 hover:bg-white/10 transition"
              >
                @lojamodelooqdi
              </a>
            </div>
          </div>
        </div>
      </footer>

      <CartAndCheckoutDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={(id) => setCart((prev) => prev.filter((i) => i.id !== id))}
        onClearCart={() => setCart([])}
        onNavigate={navigate}
      />

      <UnifiedChatWidget crossToken={crossToken} />
    </div>
  );
}
export default App;

import React, { useEffect, useState } from 'react';
import { Search, ShoppingBag, ShieldCheck, Menu, X } from 'lucide-react';

export function DemoBannerAndNav({
  categories = [],
  cartCount = 0,
  searchQuery = '',
  onSearchChange,
  onNavigate,
  onOpenCart,
  activeCategory = 'todos'
}) {
  const [mobileMenu, setMobileMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 transition-all duration-500 ${
        scrolled
          ? 'border-b border-white/15 bg-zinc-950/85 backdrop-blur-xl shadow-lg'
          : 'border-b border-white/10 bg-zinc-950/35 backdrop-blur-sm'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenu(!mobileMenu)}
            className="rounded-xl p-2 text-zinc-100 hover:bg-white/10 lg:hidden"
            aria-label="Abrir menu"
          >
            {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 text-left group"
          >
            <img
              src="/media/brand/logo-icon.jpg"
              alt="Loja Modelo"
              className="h-10 w-10 rounded-xl border border-white/25 object-cover transition duration-300 group-hover:scale-105"
            />
            <div>
              <div className="font-display text-lg font-bold tracking-wide text-zinc-100 leading-none">
                LOJA MODELO
              </div>
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-zinc-300 mt-1">
                Presentes & Tecnologia
              </div>
            </div>
          </button>
        </div>

        {/* Busca desktop */}
        <div className="hidden flex-1 max-w-md lg:block">
          <div className="relative group">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400 transition group-focus-within:text-white" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange?.(e.target.value);
                if (window.location.pathname !== '/' && !window.location.pathname.startsWith('/categoria/')) {
                  onNavigate('/');
                }
              }}
              placeholder="Buscar presentes, Lego, Barbie, eletrônicos..."
              className="w-full rounded-full border border-white/15 bg-zinc-900/70 py-2 pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-400 transition focus:border-white/50 focus:bg-zinc-900 focus:outline-none"
            />
          </div>
        </div>

        {/* Links e ações */}
        <div className="flex items-center gap-2">
          <nav className="hidden items-center gap-1 lg:flex">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider transition ${
                activeCategory === 'todos'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              Todos
            </button>
            {categories.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => onNavigate(`/categoria/${cat.slug}`)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider transition ${
                  activeCategory === cat.slug
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-zinc-900/60 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 transition"
          >
            <ShieldCheck className="h-4 w-4 text-zinc-300" />
            Painel
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            className="relative inline-flex items-center gap-2 rounded-full bg-zinc-100 px-4 py-2 text-sm font-bold text-zinc-950 shadow-md hover:bg-white hover:scale-[1.02] active:scale-[0.98] transition"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden sm:inline">Sacola</span>
            {cartCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-zinc-900 px-1.5 text-xs font-extrabold text-white">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Menu mobile */}
      {mobileMenu && (
        <div className="border-t border-white/15 bg-zinc-950/95 px-4 py-3 space-y-3 lg:hidden">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange?.(e.target.value)}
              placeholder="Buscar produtos..."
              className="w-full rounded-xl border border-white/20 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { onNavigate('/'); setMobileMenu(false); }}
              className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-zinc-100"
            >
              Todos
            </button>
            {categories.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => { onNavigate(`/categoria/${cat.slug}`); setMobileMenu(false); }}
                className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-zinc-100"
              >
                {cat.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => { onNavigate('/admin'); setMobileMenu(false); }}
              className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-zinc-100"
            >
              Painel Admin
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

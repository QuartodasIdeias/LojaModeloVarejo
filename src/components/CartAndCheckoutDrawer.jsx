import React, { useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  MessageCircle,
  QrCode,
  Trash2,
  X
} from 'lucide-react';
import { apiRequest, formatCurrency, whatsappDemoUrl } from '../lib/api.js';

export function CartAndCheckoutDrawer({
  open,
  onClose,
  items,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onNavigate
}) {
  const [step, setStep] = useState('cart'); // 'cart' | 'checkout' | 'result'
  const [cep, setCep] = useState('');
  const [quotes, setQuotes] = useState([]);
  const [selectedQuote, setSelectedQuote] = useState('retirada_demo');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponMsg, setCouponMsg] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerCpf, setCustomerCpf] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('pix_demo');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [orderResult, setOrderResult] = useState(null);

  if (!open) return null;

  const subtotalCents = items.reduce((acc, it) => acc + it.price_cents * it.quantity, 0);
  const discountCents = appliedCoupon?.discountCents || 0;
  const chosenQuoteObj = quotes.find((q) => q.id === selectedQuote);
  const shippingCents = chosenQuoteObj ? chosenQuoteObj.price_cents : 0;
  const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);

  async function handleCalcShipping() {
    setErrorMsg('');
    try {
      const res = await apiRequest('/api/shipping/quote', {
        method: 'POST',
        body: JSON.stringify({ cep, subtotalCents })
      });
      setQuotes(res.quotes || []);
      if (res.quotes?.[0]) setSelectedQuote(res.quotes[0].id);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleApplyCoupon() {
    setCouponMsg('');
    try {
      const res = await apiRequest('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: couponInput, subtotalCents })
      });
      setAppliedCoupon(res);
      setCouponMsg(`Cupom ${res.code} aplicado!`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponMsg(err.message);
    }
  }

  function fillDemoData() {
    setCustomerName('João Visitante (Teste)');
    setCustomerEmail('teste@lojamodelo.com.br');
    setCustomerPhone('(81) 99999-0000');
    setCustomerCpf('000.000.000-00');
    setCep('53401-000');
    setShippingAddress('Rua Exemplo, 123 — Centro (Demonstração)');
  }

  async function handleSubmitOrder(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await apiRequest('/api/orders/demo', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.id, quantity: i.quantity })),
          couponCode: appliedCoupon?.code || '',
          shippingCep: cep,
          shippingMethodId: selectedQuote,
          shippingAddress,
          customerName: customerName || 'Visitante Demonstração',
          customerEmail: customerEmail || 'demo@lojamodelo.com.br',
          customerPhone,
          customerCpf,
          paymentMethod
        })
      });
      setOrderResult(res.order);
      setStep('result');
      onClearCart();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs text-zinc-900">
      <div className="flex h-full w-full max-w-lg flex-col bg-zinc-100 shadow-2xl">
        {/* Topo */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-zinc-900">
              {step === 'cart' && 'Seu Carrinho'}
              {step === 'checkout' && 'Checkout Demonstrativo'}
              {step === 'result' && 'Simulação Concluída'}
            </h2>
            <p className="text-xs text-amber-700 font-semibold">
              Ambiente modelo — nenhuma cobrança real será feita
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setStep('cart'); onClose(); }}
            className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {step === 'cart' && (
            <>
              {items.length === 0 ? (
                <div className="py-16 text-center text-sm text-zinc-500">
                  Seu carrinho está vazio. Adicione produtos para testar o fluxo de compra.
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {items.map((item) => (
                      <div key={item.id} className="flex items-center gap-3 rounded-2xl border border-zinc-200 p-3">
                        <img
                          src={item.image_url || '/media/brand/logo-icon.jpg'}
                          alt={item.name}
                          className="h-16 w-16 rounded-xl bg-zinc-50 object-contain p-1"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="truncate text-sm font-semibold text-zinc-900">{item.name}</div>
                          <div className="text-xs font-bold text-zinc-700">{formatCurrency(item.price_cents)}</div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                              className="h-6 w-6 rounded border border-zinc-300 text-xs font-bold"
                            >
                              -
                            </button>
                            <span className="text-xs font-bold">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                              className="h-6 w-6 rounded border border-zinc-300 text-xs font-bold"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          className="p-1.5 text-zinc-400 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Cupom */}
                  <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2">
                    <div className="text-xs font-bold text-zinc-700">Cupom de desconto (teste: MODELO10)</div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder="MODELO10"
                        className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm uppercase"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Aplicar
                      </button>
                    </div>
                    {couponMsg && <p className="text-xs font-medium text-emerald-700">{couponMsg}</p>}
                  </div>

                  {/* Frete */}
                  <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2">
                    <div className="text-xs font-bold text-zinc-700">CEP para simular entrega</div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={cep}
                        onChange={(e) => setCep(e.target.value)}
                        placeholder="00000-000"
                        className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={handleCalcShipping}
                        className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Calcular
                      </button>
                    </div>
                    {quotes.map((q) => (
                      <label key={q.id} className="flex items-center justify-between text-xs pt-1 cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="shipping"
                            checked={selectedQuote === q.id}
                            onChange={() => setSelectedQuote(q.id)}
                          />
                          <span>{q.name} ({q.days})</span>
                        </span>
                        <span className="font-bold">{q.price_cents === 0 ? 'Grátis' : formatCurrency(q.price_cents)}</span>
                      </label>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="checkout-demo-form" onSubmit={handleSubmitOrder} className="space-y-4">
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <strong>Não digite dados bancários reais.</strong> Use o preenchimento automático abaixo para testar o fluxo completo.
                </div>
              </div>

              <button
                type="button"
                onClick={fillDemoData}
                className="w-full rounded-xl border border-dashed border-zinc-400 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-50"
              >
                Preencher com dados fictícios de teste
              </button>

              <div className="space-y-2.5">
                <input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nome completo"
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="E-mail"
                    className="rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                  />
                  <input
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="WhatsApp"
                    className="rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                <input
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Endereço (fictício para teste)"
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>

              {/* Formas de pagamento */}
              <div className="space-y-2 pt-2">
                <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Escolha o pagamento demonstrativo
                </div>

                <label className={`flex items-start gap-3 rounded-2xl border p-3.5 cursor-pointer ${paymentMethod === 'pix_demo' ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-200'}`}>
                  <input
                    type="radio"
                    name="pm"
                    checked={paymentMethod === 'pix_demo'}
                    onChange={() => setPaymentMethod('pix_demo')}
                    className="mt-1"
                  />
                  <div className="flex-1 text-sm">
                    <div className="flex items-center gap-2 font-bold text-zinc-900">
                      <QrCode className="h-4 w-4 text-emerald-600" /> Pix (QR Code de Aviso)
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Gera um QR Code que leva à página de aviso de loja modelo (sem cobrança).
                    </p>
                  </div>
                </label>

                <label className={`flex items-start gap-3 rounded-2xl border p-3.5 cursor-pointer ${paymentMethod === 'cartao_demo' ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-200'}`}>
                  <input
                    type="radio"
                    name="pm"
                    checked={paymentMethod === 'cartao_demo'}
                    onChange={() => setPaymentMethod('cartao_demo')}
                    className="mt-1"
                  />
                  <div className="flex-1 text-sm space-y-2">
                    <div className="flex items-center gap-2 font-bold text-zinc-900">
                      <CreditCard className="h-4 w-4 text-blue-600" /> Cartão de Crédito (Simulado)
                    </div>
                    {paymentMethod === 'cartao_demo' && (
                      <div className="rounded-xl border border-zinc-200 bg-white p-2.5 text-xs text-zinc-600 space-y-1.5">
                        <div className="font-mono font-bold text-zinc-800">4111 •••• •••• 1111 · Val 12/30 · CVV 000</div>
                        <div className="text-[11px] text-amber-700">
                          Cartão fictício bloqueado por segurança para demonstração.
                        </div>
                      </div>
                    )}
                  </div>
                </label>

                <label className={`flex items-start gap-3 rounded-2xl border p-3.5 cursor-pointer ${paymentMethod === 'boleto_demo' ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-200'}`}>
                  <input
                    type="radio"
                    name="pm"
                    checked={paymentMethod === 'boleto_demo'}
                    onChange={() => setPaymentMethod('boleto_demo')}
                    className="mt-1"
                  />
                  <div className="flex-1 text-sm">
                    <div className="flex items-center gap-2 font-bold text-zinc-900">
                      <Barcode className="h-4 w-4 text-zinc-700" /> Boleto Bancário (Demonstração)
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      Exibe ficha ilustrativa sem código de barras válido.
                    </p>
                  </div>
                </label>
              </div>
              {errorMsg && <p className="text-xs font-semibold text-red-600">{errorMsg}</p>}
            </form>
          )}

          {step === 'result' && orderResult && (
            <div className="space-y-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase text-zinc-500">Pedido Simulado</div>
                <div className="text-2xl font-extrabold text-zinc-900">{orderResult.order_code}</div>
                <div className="text-sm font-bold text-zinc-700 mt-1">
                  Total simulado: {formatCurrency(orderResult.total_cents)}
                </div>
              </div>

              {orderResult.payment_method === 'pix_demo' && (
                <div className="rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50/60 p-5 space-y-3">
                  <div className="text-xs font-extrabold uppercase text-amber-900">
                    QR Code de Demonstração (Não é Pix real)
                  </div>
                  <img
                    src={orderResult.qr_data_url}
                    alt="QR Code de aviso Loja Modelo"
                    className="mx-auto h-48 w-48 rounded-xl border border-zinc-200 bg-white p-2"
                  />
                  <p className="text-xs text-zinc-600">
                    Ao apontar a câmera do celular, este QR Code abre a página de aviso informando que esta loja é um modelo.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      setStep('cart');
                      onNavigate(`/demo/pagamento/${orderResult.order_code}`);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2 text-xs font-bold text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir página do QR Code agora
                  </button>
                </div>
              )}

              {orderResult.payment_method !== 'pix_demo' && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                  <strong>Aviso de Modelo:</strong> este pagamento foi apenas simulado para demonstração do fluxo. Nenhuma cobrança foi gerada.
                </div>
              )}

              <a
                href={whatsappDemoUrl(`Olá! Acabei de simular o pedido ${orderResult.order_code} na Loja Modelo e quero conversar sobre ter uma loja assim.`)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                Falar com O Quarto das Ideias no WhatsApp
              </a>
            </div>
          )}
        </div>

        {/* Rodapé */}
        {step !== 'result' && items.length > 0 && (
          <div className="border-t border-zinc-200 bg-zinc-50 p-5 space-y-3">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal</span>
                <span>{formatCurrency(subtotalCents)}</span>
              </div>
              {discountCents > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Desconto ({appliedCoupon.code})</span>
                  <span>-{formatCurrency(discountCents)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-600">
                <span>Frete (simulado)</span>
                <span>{shippingCents === 0 ? 'Grátis' : formatCurrency(shippingCents)}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-zinc-900 pt-1 border-t border-zinc-200">
                <span>Total Simulado</span>
                <span>{formatCurrency(totalCents)}</span>
              </div>
            </div>

            {step === 'cart' ? (
              <button
                type="button"
                onClick={() => setStep('checkout')}
                className="w-full rounded-xl bg-zinc-900 py-3 text-sm font-bold text-white hover:bg-zinc-800"
              >
                Continuar para Checkout Demo
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('cart')}
                  className="rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm font-semibold"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  form="checkout-demo-form"
                  disabled={submitting}
                  className="flex-1 rounded-xl bg-zinc-900 py-3 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {submitting ? 'Gerando...' : 'Confirmar Simulação'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

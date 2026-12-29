import { supabase } from './supabase.js';

// Troque pelo WhatsApp real do Tradimix (55 + DDD + número, só dígitos)
const WHATSAPP_LOJA = '5511915487150';

const modal = document.getElementById('carrinho-modal');
const listaItens = document.getElementById('carrinho-itens');
const totalEl = document.getElementById('carrinho-total');
const form = document.getElementById('checkout-form');
const msgEl = document.getElementById('checkout-msg');
const btnFinalizar = form.querySelector('.btn-finalizar');
const badgeCarrinho = document.querySelector('.badge-carrinho');
const btnAbrirCarrinho = document.querySelector('.carrinho-btn');

function formatarMoeda(valor) {
  return Number(valor).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function escaparHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function lerCarrinho() {
  return JSON.parse(localStorage.getItem('tradimix_carrinho')) || [];
}

function salvarCarrinho(itens) {
  localStorage.setItem('tradimix_carrinho', JSON.stringify(itens));
  const totalQtd = itens.reduce((soma, item) => soma + item.quantidade, 0);
  if (badgeCarrinho) badgeCarrinho.textContent = totalQtd;
}

function renderizarCarrinho() {
  const itens = lerCarrinho();

  if (itens.length === 0) {
    listaItens.innerHTML = '<p style="color:#6B7280;">Seu carrinho está vazio.</p>';
    totalEl.textContent = formatarMoeda(0);
    btnFinalizar.disabled = true;
    return;
  }

  btnFinalizar.disabled = false;

  listaItens.innerHTML = itens
    .map(
      (item) => `
        <div class="carrinho-item" data-id="${item.id}">
          <div class="carrinho-item-info">
            <strong>${escaparHtml(item.name)}</strong>
            <small>${escaparHtml(item.unit)} · ${formatarMoeda(item.price)}</small>
          </div>
          <div class="carrinho-qtd">
            <button type="button" data-acao="diminuir">−</button>
            <span>${item.quantidade}</span>
            <button type="button" data-acao="aumentar">+</button>
          </div>
        </div>
      `
    )
    .join('');

  const subtotal = itens.reduce((soma, item) => soma + item.price * item.quantidade, 0);
  totalEl.textContent = formatarMoeda(subtotal);
}

function abrirCarrinho() {
  msgEl.textContent = '';
  renderizarCarrinho();
  modal.hidden = false;
}

function fecharCarrinho() {
  modal.hidden = true;
}

// Abrir e fechar
btnAbrirCarrinho.addEventListener('click', (e) => {
  e.preventDefault();
  abrirCarrinho();
});

modal.addEventListener('click', (e) => {
  if (e.target.hasAttribute('data-fechar-carrinho')) {
    fecharCarrinho();
  }
});

// Aumentar / diminuir quantidade
listaItens.addEventListener('click', (e) => {
  const acao = e.target.dataset.acao;
  if (!acao) return;

  const itemEl = e.target.closest('.carrinho-item');
  const id = Number(itemEl.dataset.id);
  const itens = lerCarrinho();
  const item = itens.find((i) => i.id === id);
  if (!item) return;

  if (acao === 'aumentar') item.quantidade += 1;
  if (acao === 'diminuir') item.quantidade -= 1;

  const atualizados = itens.filter((i) => i.quantidade > 0);
  salvarCarrinho(atualizados);
  renderizarCarrinho();
});

// Enviar pedido: salva com validação no servidor (RPC) e abre o WhatsApp
form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const itens = lerCarrinho();
  if (itens.length === 0) return;

  const dados = new FormData(form);
  const nome = dados.get('nome').trim();
  const telefone = dados.get('telefone').trim();
  const tipo = dados.get('tipo');
  const observacoes = dados.get('observacoes').trim();

  // Enviamos APENAS id e quantidade (sem preço!)
  const payloadItens = itens.map((item) => ({
    product_id: item.id,
    quantity: item.quantidade,
  }));

  btnFinalizar.disabled = true;
  msgEl.style.color = '#6B7280';
  msgEl.textContent = 'Confirmando preços e salvando pedido...';

  const { data, error } = await supabase.rpc('create_order', {
    p_customer_name: nome,
    p_customer_phone: telefone,
    p_fulfillment_type: tipo,
    p_notes: observacoes,
    p_items: payloadItens,
  });

  if (error) {
    console.error('Erro ao criar pedido:', error);
    msgEl.style.color = '#DC2626';
    msgEl.textContent = `Não foi possível salvar: ${error.message}`;
    btnFinalizar.disabled = false;
    return;
  }

  // Monta mensagem do WhatsApp usando os preços CONFIRMADOS pelo servidor
  const linhasProdutos = data.items
    .map(
      (i) =>
        `• ${i.quantity}x ${i.name} (${i.unit}) — ${formatarMoeda(i.unit_price * i.quantity)}`
    )
    .join('\n');

  const mensagem = [
    `Olá, Tradimix! Novo pedido *#${data.order_id}*`,
    `Cliente: ${nome}`,
    `Telefone: ${telefone}`,
    `Recebimento: ${tipo === 'retirada' ? 'Retirar na loja' : 'Entrega'}`,
    '',
    '*Itens:*',
    linhasProdutos,
    '',
    `*Total estimado:* ${formatarMoeda(data.estimated_total)}`,
    observacoes ? `Observações: ${observacoes}` : '',
    '',
    '_Valores sujeitos à confirmação de peso/disponibilidade._',
  ]
    .filter(Boolean)
    .join('\n');

  const urlWhatsApp = `https://wa.me/${WHATSAPP_LOJA}?text=${encodeURIComponent(mensagem)}`;

  salvarCarrinho([]);
  renderizarCarrinho();
  form.reset();

  msgEl.style.color = '#145A32';
  msgEl.innerHTML = `Pedido #${data.order_id} salvo! <a href="${urlWhatsApp}" target="_blank" rel="noopener">Abrir no WhatsApp →</a>`;
  window.open(urlWhatsApp, '_blank', 'noopener');
});
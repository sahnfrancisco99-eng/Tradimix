import { supabase } from './supabase.js';

// 1) Pegamos os elementos do seu HTML que vamos controlar
const vitrineGrid = document.querySelector('.vitrine-grid');
const categoriasSection = document.querySelector('.categorias');
const buscaForm = document.querySelector('.busca-form');
const buscaInput = document.querySelector('.busca-form input');
const badgeCarrinho = document.querySelector('.badge-carrinho');
const secaoTitulo = document.querySelector('.secao-topo h2');

// Guarda o card verde "Sua compra, do seu jeito!" para não sumir quando recriarmos a vitrine
const cardRetirada = vitrineGrid.querySelector('.card-retirada');

// Estado em memória (guarda o que veio do banco e o filtro atual)
let todosProdutos = [];
let categoriaAtiva = 'todas';
let termoBusca = '';

// Carrinho salvo no navegador (prepara o terreno para a Etapa 3)
let carrinho = JSON.parse(localStorage.getItem('tradimix_carrinho')) || [];

// 2) Funções auxiliares
function formatarMoeda(valor) {
  return Number(valor).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

// Evita problemas se algum texto vindo do banco tiver caracteres HTML especiais
function escaparHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function atualizarBadgeCarrinho() {
  const totalItens = carrinho.reduce((soma, item) => soma + item.quantidade, 0);
  badgeCarrinho.textContent = totalItens;
}

function adicionarAoCarrinho(produtoId) {
  const produto = todosProdutos.find((p) => p.id === produtoId);
  if (!produto) return;

  const ofertaAtiva = produto.offers?.[0] ?? null;
  const precoFinal = ofertaAtiva
    ? Number(ofertaAtiva.promotional_price)
    : Number(produto.price);

  const itemExistente = carrinho.find((item) => item.id === produto.id);

  if (itemExistente) {
    itemExistente.quantidade += 1;
  } else {
    carrinho.push({
      id: produto.id,
      name: produto.name,
      unit: produto.unit,
      price: precoFinal,
      image_url: produto.image_url,
      quantidade: 1,
    });
  }

  localStorage.setItem('tradimix_carrinho', JSON.stringify(carrinho));
  atualizarBadgeCarrinho();
}

// 3) Monta o HTML de um card de produto (mesmas classes do seu CSS!)
function criarCardProduto(produto) {
  const ofertaAtiva = produto.offers?.[0] ?? null;
  const precoOriginal = Number(produto.price);
  const precoAtual = ofertaAtiva ? Number(ofertaAtiva.promotional_price) : precoOriginal;

  const temDesconto = ofertaAtiva && precoAtual < precoOriginal;
  const percentual = temDesconto
    ? Math.round((1 - precoAtual / precoOriginal) * 100)
    : 0;

  return `
    <article class="produto-card">
      ${temDesconto ? `<span class="badge-desconto">-${percentual}%</span>` : ''}
      <img
        src="${escaparHtml(produto.image_url || 'img/cesta.png')}"
        alt="${escaparHtml(produto.name)}"
      />
      <h3>${escaparHtml(produto.name)}</h3>
      <p class="produto-peso">${escaparHtml(produto.unit)}</p>
      ${temDesconto ? `<p class="preco-antigo">${formatarMoeda(precoOriginal)}</p>` : ''}
      <p class="preco-atual">${formatarMoeda(precoAtual)}</p>
      <button type="button" class="btn-adicionar" data-id="${produto.id}">
        Adicionar ao Carrinho
      </button>
    </article>
  `;
}

// 4) Filtra e desenha os produtos na tela
function renderizarProdutos() {
  const filtrados = todosProdutos.filter((produto) => {
    const bateCategoria =
      categoriaAtiva === 'todas' ||
      produto.categories?.slug === categoriaAtiva;

    const bateBusca =
      termoBusca === '' ||
      produto.name.toLowerCase().includes(termoBusca) ||
      (produto.categories?.name ?? '').toLowerCase().includes(termoBusca);

    return bateCategoria && bateBusca;
  });

  vitrineGrid.innerHTML = '';

  if (filtrados.length === 0) {
    vitrineGrid.innerHTML = `
      <p style="grid-column: 1 / -1; color: #6B7280; padding: 16px 0;">
        Nenhum produto encontrado.
      </p>
    `;
  } else {
    for (const produto of filtrados) {
      vitrineGrid.insertAdjacentHTML('beforeend', criarCardProduto(produto));
    }
  }

  // Coloca o card verde de volta no final da vitrine
  if (cardRetirada) {
    vitrineGrid.appendChild(cardRetirada);
  }
}

// 5) Busca CATEGORIAS no Supabase
async function carregarCategorias() {
  const { data: categorias, error } = await supabase
    .from('categories')
    .select('id, name, slug, icon')
    .order('sort_order', { ascending: true });

  if (error) {
    console.error('Erro ao buscar categorias:', error.message);
    return;
  }

  const cardsHtml = categorias
    .map(
      (cat) => `
        <a href="#ofertas" class="categoria-card" data-slug="${escaparHtml(cat.slug)}">
          <div class="categoria-icone">${escaparHtml(cat.icon || '🛒')}</div>
          <span>${escaparHtml(cat.name)}</span>
        </a>
      `
    )
    .join('');

  categoriasSection.innerHTML = `
    ${cardsHtml}
    <a href="#ofertas" class="categoria-card" data-slug="todas">
      <div class="categoria-icone">⊞</div>
      <span>Ver todas</span>
    </a>
  `;
}

// 6) Busca PRODUTOS + OFERTAS ATIVAS no Supabase (JOIN automático!)
async function carregarProdutos() {
  const { data, error } = await supabase
    .from('products')
    .select(`
      id,
      name,
      unit,
      price,
      image_url,
      categories ( name, slug ),
      offers ( promotional_price, start_date, end_date, active )
    `)
    .eq('available', true)
    .order('id', { ascending: true });

  if (error) {
    console.error('Erro ao buscar produtos:', error.message);
    vitrineGrid.innerHTML = `
      <p style="grid-column: 1 / -1; color: #DC2626;">
        Não foi possível carregar os produtos agora.
      </p>
    `;
    if (cardRetirada) vitrineGrid.appendChild(cardRetirada);
    return;
  }

  todosProdutos = data;
  console.log('Produtos que vieram do Supabase:', todosProdutos); // abra o F12 → Console para ver!
  renderizarProdutos();
}

// 7) Eventos (cliques e digitação)
vitrineGrid.addEventListener('click', (evento) => {
  const botao = evento.target.closest('.btn-adicionar');
  if (!botao) return;

  const produtoId = Number(botao.dataset.id);
  adicionarAoCarrinho(produtoId);

  // Feedback rápido no botão
  const textoOriginal = botao.textContent;
  botao.textContent = 'Adicionado!';
  setTimeout(() => {
    botao.textContent = textoOriginal;
  }, 800);
});

categoriasSection.addEventListener('click', (evento) => {
  const card = evento.target.closest('.categoria-card');
  if (!card) return;

  categoriaAtiva = card.dataset.slug;
  const nome = card.querySelector('span')?.textContent ?? 'Produtos';
  secaoTitulo.textContent = categoriaAtiva === 'todas' ? 'Ofertas da Semana' : nome;
  renderizarProdutos();
});

buscaForm.addEventListener('submit', (evento) => {
  evento.preventDefault(); // impede a página de recarregar
  termoBusca = buscaInput.value.trim().toLowerCase();
  renderizarProdutos();
});

buscaInput.addEventListener('input', () => {
  termoBusca = buscaInput.value.trim().toLowerCase();
  renderizarProdutos();
});

// 8) Inicia tudo quando a página carrega
atualizarBadgeCarrinho();
await carregarCategorias();
await carregarProdutos();
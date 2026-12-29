import { supabase } from './supabase.js';

const loginSection = document.getElementById('login-section');
const loginForm = document.getElementById('login-form');
const loginMsg = document.getElementById('login-msg');

const adminPanel = document.getElementById('admin-panel');
const adminEmail = document.getElementById('admin-email');
const btnLogout = document.getElementById('btn-logout');

const produtoForm = document.getElementById('produto-form');
const formTitulo = document.getElementById('form-titulo');
const categoriaSelect = document.getElementById('categoria-select');
const btnSalvar = document.getElementById('btn-salvar-produto');
const btnCancelar = document.getElementById('btn-cancelar-edicao');
const produtoMsg = document.getElementById('produto-msg');
const produtosLista = document.getElementById('produtos-lista');

const pedidosLista = document.getElementById('pedidos-lista');
const btnRecarregarPedidos = document.getElementById('btn-recarregar-pedidos');

let produtosCache = [];
let produtoEditandoId = null;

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

function dataIsoLocal(diasSomar = 0) {
  const data = new Date();
  data.setDate(data.getDate() + diasSomar);
  const y = data.getFullYear();
  const m = String(data.getMonth() + 1).padStart(2, '0');
  const d = String(data.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function mostrarMsg(el, texto, erro = false) {
  el.style.color = erro ? '#DC2626' : '#145A32';
  el.textContent = texto;
}

// ==========================================
// 1) AUTENTICAÇÃO E CHECAGEM DE ADMIN
// ==========================================
async function validarSessao(session) {
  if (!session?.user) {
    adminPanel.hidden = true;
    loginSection.hidden = false;
    return;
  }

  // Confirma se o usuário logado está na tabela public.admins
  const { data: adminRow, error } = await supabase
    .from('admins')
    .select('user_id')
    .eq('user_id', session.user.id)
    .maybeSingle();

  if (error || !adminRow) {
    await supabase.auth.signOut();
    adminPanel.hidden = true;
    loginSection.hidden = false;
    mostrarMsg(loginMsg, 'Esta conta não tem permissão de administrador.', true);
    return;
  }

  loginMsg.textContent = '';
  adminEmail.textContent = session.user.email;
  loginSection.hidden = true;
  adminPanel.hidden = false;

  await carregarCategorias();
  await carregarProdutos();
  await carregarPedidos();
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const dados = new FormData(loginForm);
  const email = dados.get('email').trim();
  const password = dados.get('password');

  mostrarMsg(loginMsg, 'Entrando...');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    mostrarMsg(loginMsg, `Falha no login: ${error.message}`, true);
    return;
  }

  await validarSessao(data.session);
});

btnLogout.addEventListener('click', async () => {
  await supabase.auth.signOut();
  adminPanel.hidden = true;
  loginSection.hidden = false;
});

// ==========================================
// 2) ABAS
// ==========================================
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('ativo'));
    tab.classList.add('ativo');

    const alvo = tab.dataset.tab;
    document.getElementById('tab-produtos').hidden = alvo !== 'produtos';
    document.getElementById('tab-pedidos').hidden = alvo !== 'pedidos';

    if (alvo === 'pedidos') carregarPedidos();
  });
});

// ==========================================
// 3) CATEGORIAS, PRODUTOS E OFERTAS (CRUD)
// ==========================================
async function carregarCategorias() {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name')
    .order('sort_order', { ascending: true });

  if (error) {
    console.error(error);
    return;
  }

  categoriaSelect.innerHTML = data
    .map((c) => `<option value="${c.id}">${escaparHtml(c.name)}</option>`)
    .join('');
}

async function carregarProdutos() {
  const { data, error } = await supabase
    .from('products')
    .select(`
      id,
      category_id,
      name,
      unit,
      price,
      image_url,
      available,
      categories ( name ),
      offers ( id, promotional_price, end_date, active )
    `)
    .order('id', { ascending: false });

  if (error) {
    mostrarMsg(produtoMsg, `Erro ao carregar produtos: ${error.message}`, true);
    return;
  }

  produtosCache = data;

  if (data.length === 0) {
    produtosLista.innerHTML = '<p style="color:#6B7280;">Nenhum produto cadastrado ainda.</p>';
    return;
  }

  produtosLista.innerHTML = data
    .map((p) => {
      const ofertaAtiva = p.offers?.find((o) => o.active) ?? null;
      return `
        <div class="item-row" data-id="${p.id}">
          <div class="item-info">
            <img src="${escaparHtml(p.image_url || 'img/cesta.png')}" alt="${escaparHtml(p.name)}" />
            <div>
              <strong>${escaparHtml(p.name)}</strong>
              <small>${escaparHtml(p.categories?.name ?? '')} · ${escaparHtml(p.unit)}</small>
              <small>
                Normal: ${formatarMoeda(p.price)}
                ${ofertaAtiva ? ` · <span class="badge-oferta">Oferta: ${formatarMoeda(ofertaAtiva.promotional_price)}</span>` : ''}
                ${!p.available ? ` · <span class="badge-pausado">Indisponível</span>` : ''}
              </small>
            </div>
          </div>
          <div class="item-acoes">
            <button type="button" class="btn-secundario" data-acao="editar">Editar</button>
            <button type="button" class="btn-perigo" data-acao="excluir">Excluir</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function resetarFormulario() {
  produtoEditandoId = null;
  produtoForm.reset();
  produtoForm.available.checked = true;
  produtoForm.end_date.value = dataIsoLocal(7);
  formTitulo.textContent = 'Cadastrar novo produto';
  btnSalvar.textContent = 'Salvar produto';
  btnCancelar.hidden = true;
}

btnCancelar.addEventListener('click', resetarFormulario);

async function uploadImagem(arquivo) {
  const ext = arquivo.name.split('.').pop()?.toLowerCase() || 'jpg';
  const caminho = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('product-images')
    .upload(caminho, arquivo, { upsert: false });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage
    .from('product-images')
    .getPublicUrl(caminho);

  return data.publicUrl;
}

produtoForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  btnSalvar.disabled = true;
  mostrarMsg(produtoMsg, 'Salvando...');

  try {
    const dados = new FormData(produtoForm);
    const arquivo = dados.get('image_file');
    let imageUrl = null;

    // Se enviou foto nova, sobe no Storage primeiro
    if (arquivo && arquivo.size > 0) {
      imageUrl = await uploadImagem(arquivo);
    } else if (produtoEditandoId) {
      // Se está editando sem trocar foto, mantém a imagem anterior
      const atual = produtosCache.find((p) => p.id === produtoEditandoId);
      imageUrl = atual?.image_url ?? null;
    }

    const payload = {
      name: dados.get('name').trim(),
      category_id: Number(dados.get('category_id')),
      unit: dados.get('unit').trim(),
      price: Number(dados.get('price')),
      available: produtoForm.available.checked,
      image_url: imageUrl,
    };

    let productId = produtoEditandoId;

    if (produtoEditandoId) {
      const { error } = await supabase
        .from('products')
        .update(payload)
        .eq('id', produtoEditandoId);
      if (error) throw error;
    } else {
      const { data, error } = await supabase
        .from('products')
        .insert(payload)
        .select('id')
        .single();
      if (error) throw error;
      productId = data.id;
    }

    // Desativa ofertas antigas do produto e cria a nova se houver preço promocional
    await supabase
      .from('offers')
      .update({ active: false })
      .eq('product_id', productId)
      .eq('active', true);

    const promoRaw = dados.get('promotional_price');
    const precoPromo = promoRaw ? Number(promoRaw) : 0;

    if (precoPromo > 0) {
      const endDate = dados.get('end_date') || dataIsoLocal(7);
      const { error: offerError } = await supabase.from('offers').insert({
        product_id: productId,
        promotional_price: precoPromo,
        start_date: dataIsoLocal(0),
        end_date: endDate,
        active: true,
      });
      if (offerError) throw offerError;
    }

    mostrarMsg(produtoMsg, 'Produto salvo com sucesso!');
    resetarFormulario();
    await carregarProdutos();
  } catch (err) {
    console.error(err);
    mostrarMsg(produtoMsg, `Erro: ${err.message}`, true);
  } finally {
    btnSalvar.disabled = false;
  }
});

produtosLista.addEventListener('click', async (e) => {
  const acao = e.target.dataset.acao;
  if (!acao) return;

  const row = e.target.closest('.item-row');
  const id = Number(row.dataset.id);
  const produto = produtosCache.find((p) => p.id === id);
  if (!produto) return;

  if (acao === 'editar') {
    produtoEditandoId = produto.id;
    formTitulo.textContent = `Editando: ${produto.name}`;
    btnSalvar.textContent = 'Atualizar produto';
    btnCancelar.hidden = false;

    produtoForm.name.value = produto.name;
    produtoForm.category_id.value = produto.category_id;
    produtoForm.unit.value = produto.unit;
    produtoForm.price.value = produto.price;
    produtoForm.available.checked = produto.available;

    const ofertaAtiva = produto.offers?.find((o) => o.active) ?? null;
    produtoForm.promotional_price.value = ofertaAtiva ? ofertaAtiva.promotional_price : '';
    produtoForm.end_date.value = ofertaAtiva ? ofertaAtiva.end_date : dataIsoLocal(7);

    produtoForm.scrollIntoView({ behavior: 'smooth' });
  }

  if (acao === 'excluir') {
    if (!confirm(`Tem certeza que deseja excluir "${produto.name}"?`)) return;

    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) {
      mostrarMsg(produtoMsg, `Erro ao excluir: ${error.message}`, true);
      return;
    }
    mostrarMsg(produtoMsg, 'Produto excluído.');
    await carregarProdutos();
  }
});

// ==========================================
// 4) PEDIDOS
// ==========================================
const STATUS_OPCOES = ['recebido', 'separando', 'pronto', 'finalizado', 'cancelado'];

async function carregarPedidos() {
  const { data, error } = await supabase
    .from('orders')
    .select(`
      id,
      customer_name,
      customer_phone,
      fulfillment_type,
      status,
      notes,
      estimated_total,
      created_at,
      order_items ( product_name, quantity, unit_price )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    pedidosLista.innerHTML = `<p style="color:#DC2626;">Erro: ${escaparHtml(error.message)}</p>`;
    return;
  }

  if (data.length === 0) {
    pedidosLista.innerHTML = '<p style="color:#6B7280;">Nenhum pedido recebido ainda.</p>';
    return;
  }

  pedidosLista.innerHTML = data
    .map((pedido) => {
      const dataFormatada = new Date(pedido.created_at).toLocaleString('pt-BR');
      const itensHtml = (pedido.order_items ?? [])
        .map(
          (i) =>
            `<li>${i.quantity}x ${escaparHtml(i.product_name)} — ${formatarMoeda(i.unit_price * i.quantity)}</li>`
        )
        .join('');

      const optionsHtml = STATUS_OPCOES.map(
        (st) => `<option value="${st}" ${pedido.status === st ? 'selected' : ''}>${st}</option>`
      ).join('');

      return `
        <div class="item-row" data-order-id="${pedido.id}" style="align-items:flex-start;">
          <div>
            <strong>Pedido #${pedido.id} — ${escaparHtml(pedido.customer_name)}</strong>
            <small>${escaparHtml(pedido.customer_phone)} · ${pedido.fulfillment_type} · ${dataFormatada}</small>
            <ul class="pedido-itens">${itensHtml}</ul>
            ${pedido.notes ? `<small style="margin-top:6px;">Obs: ${escaparHtml(pedido.notes)}</small>` : ''}
            <small style="margin-top:6px;font-weight:700;color:#145A32;">Total estimado: ${formatarMoeda(pedido.estimated_total)}</small>
          </div>
          <div class="item-acoes">
            <select data-acao="status">${optionsHtml}</select>
          </div>
        </div>
      `;
    })
    .join('');
}

pedidosLista.addEventListener('change', async (e) => {
  if (e.target.dataset.acao !== 'status') return;
  const row = e.target.closest('[data-order-id]');
  const orderId = Number(row.dataset.orderId);
  const novoStatus = e.target.value;

  const { error } = await supabase
    .from('orders')
    .update({ status: novoStatus })
    .eq('id', orderId);

  if (error) {
    alert(`Erro ao atualizar status: ${error.message}`);
    await carregarPedidos();
  }
});

btnRecarregarPedidos.addEventListener('click', carregarPedidos);

// Inicializa com a data padrão de oferta (+7 dias) e checa sessão salva
produtoForm.end_date.value = dataIsoLocal(7);
const { data: { session } } = await supabase.auth.getSession();
await validarSessao(session);
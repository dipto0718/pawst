// Treat Bazaar, Paw Angels (NGOs), Lost Paw SOS and the PAWTHER console.
import { $, $$, actions, ago, api, cartCount, empty, esc, forms, loading, locate, modal, money, onceKey, onSubmit, pageHead, saveCart, state, toast } from './core.js';
import { placeCard } from './care.js';

export async function shop(el) {
  el.innerHTML = loading('Opening the Treat Bazaar…', 'grid');
  const { products } = await api('/api/products');
  for (const id of Object.keys(state.cart)) if (!products.some((p) => p.id === id)) delete state.cart[id];
  const categories = ['All', ...new Set(products.map((p) => p.category))];
  let category = 'All';
  const vibes = ['cotton', 'cosmic', 'mango', 'mint'];
  const renderHead = () => { $('#cartCount', el).textContent = cartCount(); $('#cartCount', el).classList.toggle('hidden', !cartCount()); };
  const renderGrid = () => {
    $('#products', el).innerHTML = products.filter((p) => category === 'All' || p.category === category).map((p, i) => `<article class="card product"><div class="product-art vibe-${vibes[i % 4]}">${esc(p.emoji)}</div><div class="product-body"><span class="small muted">${esc(p.category)}</span><h3>${esc(p.name)}</h3><p class="small muted" style="flex:1">${esc(p.description)}</p><div class="row between"><span class="price">${money(p.price)}</span><button class="btn sm lime" data-a="add" data-id="${esc(p.id)}" aria-label="Add ${esc(p.name)} to cart">Add +</button></div></div></article>`).join('');
  };
  el.innerHTML = `${pageHead('🛍️ Treat Bazaar', 'Dreamy gear, snacks and care kits for your best friend.', '<button class="btn sun fab-cart" data-a="cart">🛒 Cart<span class="count" id="cartCount"></span></button>')}
    <div class="stack-lg"><div class="notice"><span>🧪</span><span>Test shop: orders are saved, but no payment is taken and nothing ships yet.</span></div>
    <div class="pills">${categories.map((c) => `<button class="pill ${c === category ? 'on' : ''}" data-a="category" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div><div class="grid" id="products"></div>
    <section class="card stack" id="orders"></section></div>`;

  const renderOrders = async () => {
    const { orders } = await api('/api/orders');
    $('#orders', el).innerHTML = `<h2>Your Orders</h2>${orders.length ? orders.map((o) => `<div class="vault-row"><div class="grow"><b>${esc(o.id)}</b><div class="small muted">${o.items.map((i) => `${i.qty}× ${esc(i.name)}`).join(', ')}</div></div><b>${money(o.total)}</b><span class="chip info">${esc(o.status)}</span></div>`).join('') : '<p class="small muted">No orders yet.</p>'}`;
  };
  const openCart = () => {
    const lines = () => Object.entries(state.cart).map(([id, qty]) => ({ product: products.find((p) => p.id === id), qty })).filter((l) => l.product);
    const once = onceKey();
    modal('Your Cart', '<div id="cartBody"></div>', (dialog, close) => {
      const draw = () => {
        const items = lines();
        const subtotal = items.reduce((sum, l) => sum + l.product.price * l.qty, 0);
        const discount = Math.min(state.me.treats, Math.floor(subtotal * 0.2));
        if (!items.length) { $('#cartBody', dialog).innerHTML = empty('🛒', 'Your cart is empty.'); return; }
        $('#cartBody', dialog).innerHTML = `${items.map((l) => `<div class="cart-line"><span style="font-size:1.5rem">${esc(l.product.emoji)}</span><div class="grow"><b>${esc(l.product.name)}</b><div class="small muted">${money(l.product.price)}</div></div><span class="qty"><button type="button" data-q="-1" data-id="${esc(l.product.id)}" aria-label="Decrease quantity">−</button><b>${l.qty}</b><button type="button" data-q="1" data-id="${esc(l.product.id)}" aria-label="Increase quantity">+</button></span></div>`).join('')}
          <form class="stack" id="checkout" style="margin-top:14px"><div class="row between"><b>Subtotal</b><span class="price">${money(subtotal)}</span></div>
          ${discount ? `<label class="row small"><input type="checkbox" name="useTreats"> Use ${discount} Treats to save ${money(discount)}</label>` : ''}
          <label class="field">Delivery name<input name="name" required maxlength="60" autocomplete="name" value="${esc(state.me.ownerName)}"></label><label class="field">Phone<input name="phone" required maxlength="20" autocomplete="tel"></label><label class="field">Address<textarea name="address" required maxlength="240" autocomplete="street-address"></textarea></label>
          <div class="notice"><span>🧪</span><span>Test order. No payment is collected.</span></div><button class="btn pink block" type="submit">Place test order</button></form>`;
        onSubmit($('#checkout', dialog), async (data) => {
          const values = Object.fromEntries(data);
          const { order, me } = await api('/api/orders', { method: 'POST', once, body: { ...values, useTreats: Boolean(values.useTreats), items: lines().map((l) => ({ id: l.product.id, qty: l.qty })) } });
          state.me = me;
          state.cart = {};
          saveCart();
          renderHead();
          close();
          toast(`Order ${order.id} placed!`);
          await renderOrders();
        });
      };
      $('#cartBody', dialog).addEventListener('click', (event) => {
        const button = event.target.closest('[data-q]');
        if (!button) return;
        const next = (state.cart[button.dataset.id] || 0) + Number(button.dataset.q);
        if (next <= 0) delete state.cart[button.dataset.id]; else state.cart[button.dataset.id] = Math.min(20, next);
        saveCart();
        renderHead();
        draw();
      });
      draw();
    });
  };
  actions(el, {
    add(button) {
      state.cart[button.dataset.id] = Math.min(20, (state.cart[button.dataset.id] || 0) + 1);
      saveCart();
      renderHead();
      toast('Added to cart 🛒');
    },
    category(button) {
      category = button.dataset.c;
      $$('.pill', el).forEach((p) => p.classList.toggle('on', p === button));
      renderGrid();
    },
    cart: openCart,
  });
  renderGrid();
  renderHead();
  await renderOrders();
}

export function angels(el) {
  el.innerHTML = `${pageHead('💛 Paw Angels', 'Find animal shelters near you to donate, volunteer or adopt.')}
    <div class="stack-lg">
      <div class="card stack"><div class="row"><button class="btn pink" data-a="near">📍 Use my location</button><form class="row grow" data-f="city" style="flex:1 1 250px;flex-wrap:nowrap"><input name="q" required maxlength="80" placeholder="Or search a city" aria-label="City"><button class="btn blue" type="submit">Search</button></form></div>
        <p class="small muted">Results come from OpenStreetMap and can be incomplete. PAWST never handles donations, so verify an organisation before you give.</p></div>
      <div class="grid wide" id="places"><div class="card" style="grid-column:1/-1">${empty('🗺️', 'Choose a location to see nearby shelters and rescue groups.')}</div></div>
      <div class="two-col">
        <section class="card tint stack"><h3>🙋 Ways to volunteer</h3><p class="small">Walk shelter dogs, foster, drive rescues, help at adoption camps, or share lost-pet alerts.</p></section>
        <section class="card tint stack"><h3>🏡 Before you adopt</h3><p class="small">Check your home, budget and time. Meet the pet, ask about vaccines and sterilisation, and plan a vet visit.</p></section>
      </div>
    </div>`;
  const search = async ({ lat, lon }) => {
    const box = $('#places', el);
    box.innerHTML = `<div style="grid-column:1/-1">${loading('Finding rescue groups…', 'grid')}</div>`;
    try {
      const { places } = await api(`/api/nearby?kind=ngo&lat=${lat}&lon=${lon}`);
      box.innerHTML = places.length ? places.map((p) => placeCard(p, 'ngo')).join('') : `<div class="card stack" style="grid-column:1/-1">${empty('🔎', 'No shelters are mapped near this location.')}<a class="btn block" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/animal+shelter+ngo/@${lat},${lon},11z">Search Google Maps</a></div>`;
    } catch (error) {
      box.innerHTML = `<div class="card stack" style="grid-column:1/-1"><p>${esc(error.message)}</p><a class="btn block" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/animal+shelter+ngo/@${lat},${lon},11z">Search Google Maps</a></div>`;
    }
  };
  actions(el, { async near() { toast('Finding your location…'); await search(await locate()); } });
  forms(el, { async city(values) { await search(await api(`/api/geocode?q=${encodeURIComponent(values.q)}`)); } });
}

export async function sos(el) {
  const render = async () => {
    const { alerts } = await api('/api/sos');
    $('#alerts', el).innerHTML = alerts.length ? alerts.map((a) => `<article class="card stack" style="${a.status === 'lost' ? 'border-color:var(--red)' : ''}"><div class="row between"><h3>${a.status === 'lost' ? '🚨' : '🎉'} ${esc(a.petName)}</h3><span class="row" style="gap:5px">${a.sample ? '<span class="chip sample">Sample</span>' : ''}<span class="chip ${a.status === 'lost' ? 'bad' : 'good'}">${a.status === 'lost' ? 'Missing' : 'Found'}</span></span></div><p class="small muted">${esc(a.species)} · 📍 ${esc(a.area)} · ${ago(a.createdAt)}</p><p>${esc(a.details)}</p>${a.contact ? `<p class="small"><b>Contact:</b> ${esc(a.contact)}</p>` : ''}${a.mine && !a.sample ? `<div class="row">${a.status === 'lost' ? `<button class="btn sm mint" data-a="found" data-id="${esc(a.id)}">Mark found</button>` : ''}<button class="btn sm" data-a="remove" data-id="${esc(a.id)}">Remove</button></div>` : ''}</article>`).join('') : `<div class="card">${empty('🌈', 'No missing pets right now.')}</div>`;
  };
  el.innerHTML = `${pageHead('📢 Lost Paw SOS', 'Raise the alarm and help missing pets get home.', '<button class="btn red" data-a="new">🚨 Report missing pet</button>')}<div class="grid wide" id="alerts">${loading()}</div>`;
  actions(el, {
    new() {
      modal('Report a missing pet', `<form class="stack" id="sosForm"><div class="form-grid"><label class="field">Pet name<input name="petName" required maxlength="40"></label><label class="field">Species<input name="species" maxlength="24" placeholder="Dog"></label><label class="field full">Last seen area<input name="area" required maxlength="100" placeholder="Neighbourhood or landmark"></label><label class="field full">Description<textarea name="details" required maxlength="300" placeholder="Colour, collar, size, temperament"></textarea></label><label class="field full">Contact shown to members<input name="contact" required maxlength="60" placeholder="Phone or email"></label></div><div class="notice"><span>⚠️</span><span>Your contact will be visible to everyone signed in. Avoid sharing your home address.</span></div><button class="btn red block" type="submit">Send SOS</button></form>`, (dialog, close) => {
        onSubmit($('#sosForm', dialog), async (data, once) => {
          await api('/api/sos', { method: 'POST', once, body: Object.fromEntries(data) });
          close();
          toast('SOS is live.');
          await render();
        });
      });
    },
    async found(button) { await api(`/api/sos/${button.dataset.id}/found`, { method: 'POST' }); toast('Wonderful news! 🎉'); await render(); },
    async remove(button) {
      if (!confirm('Remove this alert?')) return;
      await api(`/api/sos/${button.dataset.id}`, { method: 'DELETE' });
      await render();
    },
  });
  await render();
}

const healthPanel = ({ performance: p, backup: b }) => `<div class="kpis">${[['Usual response', `${p.p50} ms`], ['Slowest 5% (p95)', `${p.p95} ms`], ['Requests since start', p.requests], ['Server errors', p.serverErrors]].map(([k, v]) => `<div class="kpi"><b>${esc(v)}</b><span class="small muted">${k}</span></div>`).join('')}</div>
  <section class="card stack"><div class="row between"><h2>Backups</h2><button class="btn sm lime" data-a="backup">Back up now</button></div><p class="small muted">${b ? `Last backup ${esc(ago(b.at))} · ${Math.max(1, Math.round(b.bytes / 1024))} KB · ${Number(b.count)} kept` : 'No backups yet.'}</p></section>
  <section class="card table-wrap"><h2>Slowest requests</h2><table><thead><tr><th>Request</th><th>Count</th><th>p95</th></tr></thead><tbody>${p.slowest.map((r) => `<tr><td>${esc(r.route)}${r.external ? ' <span class="chip info">Outside service</span>' : ''}</td><td>${Number(r.count)}</td><td>${Number(r.p95)} ms</td></tr>`).join('')}</tbody></table></section>`;

export async function pawther(el) {
  if (state.me.role !== 'pawther') {
    el.innerHTML = `<div class="card">${empty('🐆', 'Only PAWTHER can enter this den.')}</div>`;
    return;
  }
  let tab = 'overview';
  const tabs = [['overview', '📊 Overview'], ['moderate', '🚩 Moderation'], ['users', '🐾 Pets'], ['sitters', '🧑‍🍼 Sitters'], ['orders', '📦 Orders'], ['catalog', '🛍️ Catalog'], ['vets', '🩺 Vets'], ['school', '🎓 Videos'], ['health', '⚙️ Health']];
  const render = async () => {
    const data = await api('/api/pawther/overview');
    const s = data.stats;
    const panels = {
      overview: `<div class="kpis">${[['Real pets', s.pets], ['Sample pets', s.samplePets], ['Posts', s.posts], ['Test orders', s.orders], ['Test sales', money(s.revenue)], ['Open reports', s.openReports], ['Pending sitters', s.pendingSitters], ['Pets missing', s.lostPets]].map(([k, v]) => `<div class="kpi"><b>${esc(v)}</b><span class="small muted">${k}</span></div>`).join('')}</div>`,
      health: healthPanel(data),
      moderate: `<section class="card stack"><h2>Reports</h2>${data.reports.length ? data.reports.map((r) => `<div class="vault-row"><div class="grow"><b>${esc(r.author)}</b><div class="small">${esc(r.text)}</div><div class="small muted">${esc(r.reason)}</div></div><button class="btn sm red" data-a="report" data-id="${esc(r.id)}" data-action="hide">Hide post</button><button class="btn sm" data-a="report" data-id="${esc(r.id)}" data-action="dismiss">Dismiss</button></div>`).join('') : empty('✨', 'No open reports.')}</section>`,
      users: `<section class="card table-wrap"><table><thead><tr><th>Pet</th><th>Owner</th><th>Email</th><th>Status</th><th></th></tr></thead><tbody>${data.users.map((u) => `<tr><td>${esc(u.emoji)} <a href="#/pawfile/${esc(u.id)}">${esc(u.name)}</a></td><td>${esc(u.owner)}</td><td>${esc(u.email || '-')}</td><td>${u.banned ? '<span class="chip bad">Suspended</span>' : u.demo ? '<span class="chip sample">Sample</span>' : '<span class="chip good">Active</span>'}</td><td><button class="btn sm" data-a="ban" data-id="${esc(u.id)}">${u.banned ? 'Restore' : 'Suspend'}</button></td></tr>`).join('')}</tbody></table></section>`,
      sitters: `<section class="card stack"><h2>Applications</h2>${data.pending.length ? data.pending.map((c) => `<div class="vault-row"><div class="grow"><b>${esc(c.name)}</b> · ${esc(c.city)} · ${money(c.rate)}<div class="small">${esc(c.bio)}</div><div class="small muted">${esc(c.services.join(', '))} · ${esc(c.contact)}</div></div><button class="btn sm mint" data-a="sitter" data-id="${esc(c.id)}" data-ok="1">Approve</button><button class="btn sm" data-a="sitter" data-id="${esc(c.id)}">Reject</button></div>`).join('') : empty('🧑‍🍼', 'No pending applications.')}</section><section class="card stack"><h2>Hire requests</h2>${data.bookings.length ? data.bookings.map((b) => `<div class="vault-row"><div class="grow"><b>${esc(b.caretakerName)}</b><div class="small muted">${esc(b.service)} · ${esc(b.date)} · ${esc(b.contact)}</div></div><span class="chip">${esc(b.status)}</span></div>`).join('') : '<p class="muted small">No requests yet.</p>'}</section>`,
      orders: `<section class="card table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>${data.orders.map((o) => `<tr><td>${esc(o.id)}</td><td>${esc(o.name)}<div class="small muted">${esc(o.phone)}</div></td><td>${money(o.total)}</td><td><select data-order="${esc(o.id)}" aria-label="Status for ${esc(o.id)}">${['Placed (test order)', 'Packed', 'Shipped', 'Delivered', 'Cancelled'].map((st) => `<option ${st === o.status ? 'selected' : ''}>${st}</option>`).join('')}</select></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No orders yet.</td></tr>'}</tbody></table></section>`,
      catalog: `<form class="card form-grid" data-f="product"><label class="field">Name<input name="name" required maxlength="60"></label><label class="field">Category<input name="category" maxlength="24"></label><label class="field">Price<input type="number" name="price" min="1" required></label><label class="field">Emoji<input name="emoji" maxlength="12"></label><label class="field full">Description<input name="description" maxlength="160"></label><button class="btn lime full" type="submit">Add product</button></form><section class="card stack">${data.products.map((p) => `<div class="vault-row"><span style="font-size:1.3rem">${esc(p.emoji)}</span><b class="grow">${esc(p.name)}</b><span>${money(p.price)}</span><button class="btn sm" data-a="delProduct" data-id="${esc(p.id)}">Remove</button></div>`).join('')}</section>`,
      vets: `<form class="card form-grid" data-f="vet"><label class="field">Vet name<input name="name" required maxlength="60"></label><label class="field">Specialty<input name="specialty" required maxlength="40"></label><label class="field">Treats<input name="treats" maxlength="40"></label><label class="field">Years of experience<input type="number" name="years" min="0" max="70"></label><div class="notice full"><span>⚠️</span><span>Verify each vet's license before adding them.</span></div><button class="btn lime full" type="submit">Add vet</button></form><section class="card stack">${data.vets.map((v) => `<div class="vault-row"><b class="grow">${esc(v.name)} <span class="small muted">${esc(v.specialty)}</span></b>${v.sample ? '<span class="chip sample">Sample</span>' : ''}<button class="btn sm" data-a="delVet" data-id="${esc(v.id)}">Remove</button></div>`).join('')}</section>`,
      school: `<section class="card stack"><h2>Attach YouTube videos</h2>${data.lessons.map((l) => `<form class="vault-row" data-f="video" data-id="${esc(l.id)}"><b class="grow" style="flex-basis:200px">${esc(l.title)}</b><input style="flex:2 1 220px;width:auto" name="url" value="${l.videoId ? `https://youtu.be/${esc(l.videoId)}` : ''}" placeholder="YouTube link" aria-label="Video for ${esc(l.title)}"><button class="btn sm lime" type="submit">Save</button></form>`).join('')}</section>`,
    };
    el.innerHTML = `<div class="stack-lg"><header class="card pawther-head"><h1>🐆 PAWTHER Console</h1><p>All of Pawstation, under one mighty paw.</p></header>
      <div class="pills">${tabs.map(([k, label]) => `<button class="pill ${k === tab ? 'on' : ''}" data-a="tab" data-k="${k}">${label}</button>`).join('')}</div><div class="stack-lg">${panels[tab]}</div></div>`;
  };
  el.addEventListener('change', async (event) => {
    const select = event.target.closest('[data-order]');
    if (!select) return;
    try { await api(`/api/pawther/orders/${select.dataset.order}`, { method: 'POST', body: { status: select.value } }); toast('Order updated.'); } catch (error) { toast(error.message, 'bad'); }
  });
  actions(el, {
    async tab(button) { tab = button.dataset.k; await render(); },
    async report(button) { await api(`/api/pawther/reports/${button.dataset.id}`, { method: 'POST', body: { action: button.dataset.action } }); toast('Report resolved.'); await render(); },
    async ban(button) { const { banned } = await api(`/api/pawther/users/${button.dataset.id}/ban`, { method: 'POST' }); toast(banned ? 'Pawfile suspended.' : 'Pawfile restored.'); await render(); },
    async sitter(button) { await api(`/api/pawther/caretakers/${button.dataset.id}`, { method: 'POST', body: { approve: Boolean(button.dataset.ok) } }); toast('Application updated.'); await render(); },
    async backup() { await api('/api/pawther/backup', { method: 'POST' }); toast('Backup saved.'); await render(); },
    async delProduct(button) { if (!confirm('Remove this product?')) return; await api(`/api/pawther/products/${button.dataset.id}`, { method: 'DELETE' }); await render(); },
    async delVet(button) { if (!confirm('Remove this vet?')) return; await api(`/api/pawther/vets/${button.dataset.id}`, { method: 'DELETE' }); await render(); },
  });
  forms(el, {
    async product(values) { await api('/api/pawther/products', { method: 'POST', body: values }); toast('Product added.'); await render(); },
    async vet(values) { await api('/api/pawther/vets', { method: 'POST', body: values }); toast('Vet added.'); await render(); },
    async video(values, form) { await api(`/api/pawther/lessons/${form.dataset.id}/video`, { method: 'POST', body: values }); toast('Video saved.'); },
  });
  await render();
}

// Dreamfeed, Pawfile, Sniff Match, Bark Translator and Daily Quests.
import { $, $$, actions, ago, api, avatar, burst, debounce, empty, esc, forms, loading, modal, onceKey, onSubmit, pageHead, resizeImage, reward, state, toast, zoomies } from './core.js';

const VIBES = ['cotton', 'cosmic', 'mango', 'mint'];
const STATS = [['zoomies', '⚡ Zoomies'], ['snacks', '🍖 Snacks'], ['floof', '☁️ Floof'], ['chaos', '🌀 Chaos']];

function postCard(post) {
  const art = post.image
    ? `<img class="post-img" src="${esc(post.image)}" alt="Photo posted by ${esc(post.author.name)}"${post.imageWidth ? ` width="${Number(post.imageWidth)}" height="${Number(post.imageHeight)}"` : ''} loading="lazy" decoding="async">`
    : post.art ? `<div class="post-art vibe-${esc(post.vibe)}"><span>${esc(post.art)}</span></div>` : '';
  return `<article class="card post" data-post="${esc(post.id)}">
    <div class="post-head">${avatar(post.author, '', post.author.id)}
      <div class="grow"><a class="post-name" href="#/pawfile/${esc(post.author.id)}">${esc(post.author.name)}${post.author.role === 'pawther' ? ' 👑' : ''}</a><div class="muted small">${ago(post.createdAt)}</div></div>
    </div>
    ${post.text ? `<p class="post-text">${esc(post.text)}</p>` : ''}${art}
    <div class="post-actions">
      <button class="icon-btn ${post.booped ? 'on' : ''}" data-a="boop" aria-pressed="${post.booped}" aria-label="Boop this post"><span>🐾</span><span data-count>${post.boops}</span> Boops</button>
      <button class="icon-btn" data-a="toggleComments"><span>💬</span>${post.comments.length} Woofbacks</button>
      <span class="grow"></span>
      ${post.mine ? '<button class="icon-btn" data-a="deletePost" aria-label="Delete post">🗑️</button>' : '<button class="icon-btn" data-a="report" aria-label="Report post">🚩</button>'}
    </div>
    <div class="comments hidden">
      ${post.comments.map((c) => `<div class="comment">${avatar(c.author, '', c.author.id)}<div><b>${esc(c.author.name)}</b> ${esc(c.text)}</div></div>`).join('')}
      <form class="comment-form" data-f="comment"><input name="text" maxlength="240" required placeholder="Woof back…" aria-label="Write a Woofback"><button class="btn sm lime" type="submit">Send</button></form>
    </div>
  </article>`;
}

function postHandlers(root, reload) {
  const idOf = (node) => node.closest('[data-post]').dataset.post;
  actions(root, {
    async boop(button, event) {
      const show = (booped, boops) => {
        button.classList.toggle('on', booped);
        button.setAttribute('aria-pressed', booped);
        $('[data-count]', button).textContent = boops;
      };
      // Show the Boop straight away, then undo it if the server says no.
      const before = [button.classList.contains('on'), Number($('[data-count]', button).textContent)];
      show(!before[0], before[1] + (before[0] ? -1 : 1));
      if (!before[0]) burst(event.clientX, event.clientY);
      try {
        const data = await api(`/api/posts/${idOf(button)}/boop`, { method: 'POST' });
        show(data.booped, data.boops);
        reward(data.earned);
      } catch (error) { show(...before); throw error; }
    },
    toggleComments(button) { $('.comments', button.closest('.post')).classList.toggle('hidden'); },
    async report(button) {
      await api(`/api/posts/${idOf(button)}/report`, { method: 'POST', body: { reason: 'Reported by a pet' } });
      toast('Sent to PAWTHER for review.');
    },
    async deletePost(button) {
      if (!confirm('Delete this post? This cannot be undone.')) return;
      await api(`/api/posts/${idOf(button)}`, { method: 'DELETE' });
      button.closest('.post').remove();
      toast('Post deleted.');
    },
    ...root.extraActions,
  });
  forms(root, {
    async comment(values, form) {
      const card = form.closest('.post');
      const { post } = await api(`/api/posts/${card.dataset.post}/comments`, { method: 'POST', body: values });
      const holder = document.createElement('div');
      holder.innerHTML = postCard(post);
      const fresh = holder.firstElementChild;
      $('.comments', fresh).classList.remove('hidden');
      card.replaceWith(fresh);
    },
    ...root.extraForms,
  });
  return reload;
}

export async function feed(el) {
  let tab = 'all';
  let vibe = state.me.pet.aura;
  let photo = null;
  let postKey = onceKey();
  el.innerHTML = `${pageHead('Dreamfeed', `Hey ${esc(state.me.pet.name)}, the clouds are full of gossip today.`, '<button class="btn sun" data-a="zoom">⚡ Zoomies!</button>')}
    <div class="feed-layout"><div class="stack-lg">
      <input type="search" id="petSearch" maxlength="40" placeholder="🔍 Find pets by name, breed or species" aria-label="Find pets">
      <div class="bubbles" id="bubbles" aria-live="polite"></div>
      <form class="card composer stack" data-f="post">
        <div class="row" style="align-items:flex-start;flex-wrap:nowrap">${avatar(state.me.pet)}<textarea name="text" maxlength="500" placeholder="What's the bark today, ${esc(state.me.pet.name)}?" aria-label="Write a post"></textarea></div>
        <img id="photoPreview" class="hidden" alt="Selected photo preview" style="max-height:240px;border-radius:16px;border:3px solid var(--line)">
        <div class="row between">
          <div class="row">
            <label class="btn sm" style="cursor:pointer">📷 Photo<input class="sr" id="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
            <span class="row" style="gap:6px" role="group" aria-label="Post vibe">${VIBES.map((v) => `<button type="button" class="swatch vibe-${v} ${v === vibe ? 'on' : ''}" data-a="vibe" data-v="${v}" aria-label="${v} vibe"></button>`).join('')}</span>
          </div>
          <button class="btn pink" type="submit">Bark it 📣</button>
        </div>
      </form>
      <div class="pills" role="tablist">${[['all', '🌈 Fresh'], ['hot', '🔥 Most booped'], ['following', '👃 Following']].map(([k, label]) => `<button class="pill ${k === tab ? 'on' : ''}" role="tab" data-a="tab" data-k="${k}">${label}</button>`).join('')}</div>
      <div class="stack-lg" id="posts">${loading('Loading posts…', 'post')}</div>
      <button class="btn block hidden" id="morePosts" data-a="more">Show more posts</button>
    </div>
    <aside class="feed-side">
      <a class="card" href="#/emergency" style="background:var(--red);color:#fff;text-decoration:none"><h3>🚑 Pet emergency?</h3><p class="small">Get first-aid steps from Pawramedic right now.</p></a>
      <div class="card stack" id="sideQuests"></div>
      <a class="card tint" href="#/sos" style="text-decoration:none"><h3>📢 Lost Paw SOS</h3><p class="small muted">Help bring a missing pet home.</p></a>
    </aside></div>`;

  let next = null;
  let request = 0;
  const watcher = new IntersectionObserver((entries) => { if (entries.at(-1).isIntersecting) loadMore().catch((error) => toast(error.message, 'bad')); }, { rootMargin: '500px' });
  const showMore = () => $('#morePosts', el).classList.toggle('hidden', !next);
  const loadPosts = async () => {
    const mine = ++request;
    next = null;
    showMore();
    const page = await api(`/api/feed?tab=${tab}`);
    if (mine !== request) return;
    const { posts } = page;
    next = page.next;
    showMore();
    $('#posts', el).innerHTML = posts.length ? posts.map(postCard).join('') : `<div class="card">${empty('🦴', 'Nothing here yet. Follow some pets or post first.')}</div>`;
  };
  let fetching = null;
  const loadMore = async () => {
    if (!next || fetching === next) return;
    const mine = request;
    fetching = next;
    let page;
    try { page = await api(`/api/feed?tab=${tab}&after=${encodeURIComponent(next)}`); } finally { fetching = null; }
    if (mine !== request) return;
    next = page.next;
    const shown = new Set($$('[data-post]', $('#posts', el)).map((card) => card.dataset.post));
    $('#posts', el).insertAdjacentHTML('beforeend', page.posts.filter((p) => !shown.has(p.id)).map(postCard).join(''));
    showMore();
    // Watching afresh reports the position again, in case the reader is still near the end.
    watcher.unobserve($('#morePosts', el));
    watcher.observe($('#morePosts', el));
  };
  const renderQuests = () => {
    const quests = state.me.quests;
    const done = quests.filter((q) => q.done).length;
    $('#sideQuests', el).innerHTML = `<div class="row between"><h3>Daily Quests</h3><span class="chip">🍖 ${state.me.treats}</span></div>
      <div class="progress" role="progressbar" aria-valuenow="${done}" aria-valuemax="${quests.length}" aria-label="Quests complete"><i style="width:${(done / quests.length) * 100}%"></i></div>
      <p class="small muted">${done} of ${quests.length} done today</p><a class="btn sm block" href="#/quests">See quests</a>`;
  };

  el.extraActions = {
    zoom() { zoomies(); },
    more: loadMore,
    vibe(button) {
      vibe = button.dataset.v;
      $$('.swatch', el).forEach((s) => s.classList.toggle('on', s === button));
    },
    async tab(button) {
      tab = button.dataset.k;
      $$('.pill', el).forEach((p) => p.classList.toggle('on', p === button));
      $('#posts', el).innerHTML = loading('Loading posts…', 'post');
      await loadPosts();
    },
  };
  el.extraForms = {
    async post(values, form) {
      const art = photo ? null : ['✨', '🌈', '🦴', '🌙', '☁️', '🍖', '🎈', '🪐'][parseInt(postKey[0], 16) % 8];
      const { earned } = await api('/api/posts', { method: 'POST', once: postKey, body: { text: values.text, image: photo, vibe, art } });
      postKey = onceKey();
      form.reset();
      photo = null;
      $('#photoPreview', el).classList.add('hidden');
      toast('Barked into the dreamworld!');
      reward(earned);
      const fresh = await api('/api/me');
      state.me = fresh.me;
      renderQuests();
      await loadPosts();
    },
  };
  postHandlers(el);

  $('#photo', el).addEventListener('change', async (event) => {
    const [file] = event.target.files;
    if (!file) return;
    try {
      photo = await resizeImage(file);
      const preview = $('#photoPreview', el);
      preview.src = photo;
      preview.classList.remove('hidden');
    } catch (error) { toast(error.message, 'bad'); event.target.value = ''; }
  });

  renderQuests();
  let search = 0;
  const loadPets = async (q = '') => {
    const mine = ++search;
    const { pets } = await api(`/api/pets?q=${encodeURIComponent(q)}`);
    if (mine !== search) return;
    const others = pets.filter((p) => p.id !== state.me.id).slice(0, 12);
    $('#bubbles', el).innerHTML = others.length ? others.map((p) => `<a class="bubble" href="#/pawfile/${esc(p.id)}">${avatar(p.pet)}<span>${esc(p.pet.name.split(' ')[0])}</span></a>`).join('') : '<p class="bubble-note">No pets found.</p>';
  };
  const findPets = debounce((q) => loadPets(q).catch((error) => toast(error.message, 'bad')));
  $('#petSearch', el).addEventListener('input', (event) => findPets(event.target.value.trim()));
  await Promise.all([loadPets(), loadPosts()]);

  // Fetch the next page just before the reader reaches the end. The button stays as a fallback.
  watcher.observe($('#morePosts', el));
  return () => watcher.disconnect();
}

function socialPanel(pet, own) {
  const networks = [['instagram', 'Instagram', 'ig', 'IG', (h) => `https://www.instagram.com/${encodeURIComponent(h)}/`], ['facebook', 'Facebook', 'fb', 'f', (h) => `https://www.facebook.com/${encodeURIComponent(h)}`]];
  const rows = networks.map(([key, label, cls, mark, link]) => {
    const linked = pet.social[key];
    if (!linked && !own) return '';
    const canLink = linked && /^[A-Za-z0-9._-]+$/.test(linked.handle);
    return `<div class="social-row"><span class="social-ico ${cls}">${mark}</span><div class="grow"><b>${label}</b><div class="small muted">${linked ? (canLink ? `<a href="${esc(link(linked.handle))}" target="_blank" rel="noopener noreferrer">@${esc(linked.handle)}</a>` : esc(linked.handle)) : 'Not connected'}</div></div>
      ${linked ? `<span class="chip ${linked.verified ? 'good' : 'warn'}">${linked.verified ? 'Verified' : 'Unverified'}</span>` : ''}
      ${own ? (linked ? `<button class="btn sm" data-a="unlink" data-p="${key}">Remove</button>` : `<button class="btn sm blue" data-a="link" data-p="${key}" data-label="${label}">Connect</button>`) : ''}</div>`;
  }).join('');
  return rows || '<p class="muted small">No owner accounts linked yet.</p>';
}

export async function pawfile(el, id, query) {
  const targetId = id || state.me.id;
  if (!el.dataset.bound) el.innerHTML = loading('Opening Pawfile…', 'post');
  const { pet: person, posts } = await api(`/api/pets/${encodeURIComponent(targetId)}`);
  const own = person.id === state.me.id;
  const p = person.pet;
  el.innerHTML = `<div class="stack-lg">
    <section class="card paw-hero">
      <div class="paw-banner vibe-${esc(p.aura)}"></div>
      <div class="paw-main stack">
        <div class="paw-top">${avatar(p, 'xl')}
          <div class="paw-actions">${own ? '<button class="btn lime" data-a="edit">✏️ Edit Pawfile</button><button class="btn" data-a="share">🔗 Share</button>' : `<button class="btn ${person.isFollowing ? '' : 'pink'}" data-a="follow">${person.isFollowing ? 'Following' : '👃 Follow'}</button>`}</div>
        </div>
        <div><h1>${esc(p.name)} ${person.role === 'pawther' ? '👑' : ''}</h1>
          <div class="row" style="margin-top:7px"><span class="chip info">${esc(p.species)}</span><span class="chip">${esc(p.breed)}</span>${p.age ? `<span class="chip">${esc(p.age)}</span>` : ''}<span class="chip good">Mood: ${esc(p.mood)}</span>${person.demo ? '<span class="chip sample">Sample pet</span>' : ''}</div></div>
        <p>${esc(p.bio)}</p>
        <div class="paw-stats">
          <div class="stat-tile"><b>${person.posts}</b><span class="small">Posts</span></div>
          <div class="stat-tile"><b data-followers>${person.followers}</b><span class="small">Followers</span></div>
          <div class="stat-tile"><b>${person.following}</b><span class="small">Following</span></div>
          <div class="stat-tile"><b>${person.treats}</b><span class="small">Treats</span></div>
        </div>
      </div>
    </section>
    <div class="two-col">
      <section class="card stack"><h2>Power Levels</h2>${STATS.map(([key, label]) => `<div class="meter"><span>${label}</span><div class="meter-track"><i style="width:${Number(p.stats[key])}%"></i></div><span>${Number(p.stats[key])}</span></div>`).join('')}</section>
      <section class="card stack"><h2>Owner Links</h2>${socialPanel(person, own)}
        <h3>Badges</h3><div class="badge-grid">${person.badges.length ? person.badges.map((b) => `<span class="chip">${b.emoji} ${esc(b.name)}</span>`).join('') : '<span class="muted small">No badges yet. Complete quests to earn them.</span>'}</div>
      </section>
    </div>
    <section class="stack"><h2 style="color:#fff;text-shadow:2px 2px 0 var(--line)">Dream Diary</h2>
      <div class="stack-lg">${posts.length ? posts.map(postCard).join('') : `<div class="card">${empty('🌙', 'No posts yet.')}</div>`}</div></section>
  </div>`;

  if (query?.get('social') === 'linked') toast('Account connected!');
  if (query?.get('social') === 'failed') toast('Could not connect that account. Try again.', 'bad');
  if (query?.get('social') === 'setup') toast('Verified login needs Meta app keys. See the README.', 'bad');

  const rerender = async () => {
    const fresh = await api('/api/me');
    state.me = fresh.me;
    document.dispatchEvent(new CustomEvent('pawst:me'));
    await pawfile(el, id);
  };

  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  el.extraActions = {
    async follow(button) {
      const current = button.textContent.includes('Following');
      const data = await api(`/api/pets/${encodeURIComponent(targetId)}/follow`, { method: 'POST' });
      button.textContent = data.isFollowing ? 'Following' : '👃 Follow';
      button.classList.toggle('pink', !data.isFollowing);
      $('[data-followers]', el).textContent = data.followers;
      if (!current) toast(`You are now sniffing around ${p.name}.`);
    },
    edit() { editPawfile(rerender); },
    async share() {
      const url = `${location.origin}/#/pawfile/${state.me.id}`;
      try { await navigator.clipboard.writeText(url); toast('Pawfile link copied!'); } catch { prompt('Copy your Pawfile link:', url); }
    },
    link(button) { connectSocial(button.dataset.p, button.dataset.label, rerender); },
    async unlink(button) {
      await api(`/api/me/social/${button.dataset.p}`, { method: 'DELETE' });
      await rerender();
    },
  };
  postHandlers(el);
}

function connectSocial(provider, label, done) {
  if (state.config.oauth[provider]) { location.href = `/auth/${provider}/start`; return; }
  modal(`Connect ${label}`, `<form class="stack" id="socialForm">
    <div class="notice info"><span>ℹ️</span><span>Verified sign-in is off until Meta app keys are added. For now this shows your username as an unverified link.</span></div>
    <label class="field">${label} username<input name="handle" required maxlength="50" placeholder="your.username" autocomplete="off"></label>
    <button class="btn blue block" type="submit">Add link</button></form>`, (dialog, close) => {
    onSubmit($('#socialForm', dialog), async (data) => {
      await api('/api/me/social', { method: 'POST', body: { provider, handle: data.get('handle') } });
      close();
      await done();
    });
  });
}

function editPawfile(done) {
  const p = state.me.pet;
  let aura = p.aura;
  modal('Edit Pawfile', `<form class="stack" id="editForm">
    <div class="form-grid">
      <label class="field">Pet name<input name="name" value="${esc(p.name)}" maxlength="40" required></label>
      <label class="field">Emoji<input name="emoji" value="${esc(p.emoji)}" maxlength="12"></label>
      <label class="field">Species<input name="species" value="${esc(p.species)}" maxlength="24"></label>
      <label class="field">Breed<input name="breed" value="${esc(p.breed)}" maxlength="40"></label>
      <label class="field">Age<input name="age" value="${esc(p.age)}" maxlength="20"></label>
      <label class="field">Current mood<input name="mood" value="${esc(p.mood)}" maxlength="40"></label>
      <label class="field full">Bio<textarea name="bio" maxlength="180">${esc(p.bio)}</textarea></label>
    </div>
    <div class="row"><b class="small">Aura</b>${VIBES.map((v) => `<button type="button" class="swatch vibe-${v} ${v === aura ? 'on' : ''}" data-v="${v}" aria-label="${v} aura"></button>`).join('')}</div>
    ${STATS.map(([key, label]) => `<label class="field">${label}<input type="range" name="${key}" min="0" max="100" value="${Number(p.stats[key])}"></label>`).join('')}
    <button class="btn pink block" type="submit">Save Pawfile</button></form>`, (dialog, close) => {
    $$('.swatch', dialog).forEach((swatch) => swatch.addEventListener('click', () => {
      aura = swatch.dataset.v;
      $$('.swatch', dialog).forEach((s) => s.classList.toggle('on', s === swatch));
    }));
    onSubmit($('#editForm', dialog), async (data) => {
      const v = Object.fromEntries(data);
      await api('/api/me/pet', { method: 'PATCH', body: { name: v.name, emoji: v.emoji, species: v.species, breed: v.breed, age: v.age, mood: v.mood, bio: v.bio, aura, stats: { zoomies: v.zoomies, snacks: v.snacks, floof: v.floof, chaos: v.chaos } } });
      close();
      toast('Pawfile updated!');
      await done();
    });
  });
}

export async function sniff(el) {
  el.innerHTML = `${pageHead('Sniff Match', 'Swipe right to sniff, left to pass. Match both ways and plan a playdate.')}<div class="sniff-wrap stack-lg"><div id="deck">${loading()}</div><section class="card stack" id="matches"></section></div>`;
  let { candidates, matches } = await api('/api/sniff');

  const renderMatches = () => {
    $('#matches', el).innerHTML = `<h2>Your Matches 💘</h2>${matches.length
      ? `<div class="row">${matches.map((m) => `<a class="bubble" style="color:inherit;text-shadow:none" href="#/pawfile/${esc(m.id)}">${avatar(m.pet)}<span>${esc(m.pet.name.split(' ')[0])}</span></a>`).join('')}</div>`
      : '<p class="muted small">No matches yet. Keep sniffing.</p>'}`;
  };
  const renderDeck = () => {
    const next = candidates[0];
    if (!next) { $('#deck', el).innerHTML = `<div class="card">${empty('🌈', 'You sniffed everyone. Come back when new pets arrive.')}</div>`; return; }
    const p = next.pet;
    $('#deck', el).innerHTML = `<article class="card sniff-card" id="sniffCard">
      <span class="sniff-stamp stamp-yes">SNIFF!</span><span class="sniff-stamp stamp-no">NOPE</span>
      <div class="sniff-art vibe-${esc(p.aura)}">${esc(p.emoji)}</div>
      <div class="stack" style="padding:15px"><div class="row between"><h2>${esc(p.name)}</h2>${next.demo ? '<span class="chip sample">Sample pet</span>' : ''}</div>
        <div class="row"><span class="chip info">${esc(p.species)}</span><span class="chip">${esc(p.breed)}</span>${p.age ? `<span class="chip">${esc(p.age)}</span>` : ''}</div><p>${esc(p.bio)}</p>
        ${STATS.slice(0, 2).map(([key, label]) => `<div class="meter"><span>${label}</span><div class="meter-track"><i style="width:${Number(p.stats[key])}%"></i></div><span>${Number(p.stats[key])}</span></div>`).join('')}</div>
    </article><div class="sniff-buttons"><button class="btn" data-a="pass" aria-label="Pass">👋 Pass</button><button class="btn pink" data-a="like" aria-label="Sniff">👃 Sniff</button></div>`;
    bindDrag($('#sniffCard', el));
  };
  const decide = async (like) => {
    const current = candidates[0];
    if (!current) return;
    const data = await api(`/api/sniff/${current.id}`, { method: 'POST', body: { like } });
    candidates = candidates.slice(1);
    reward(data.earned);
    if (data.matched) {
      matches = [...matches, data.pet];
      renderMatches();
      burst(innerWidth / 2, innerHeight / 2, '💘');
      modal("It's a match!", `<div class="stack center"><div class="row" style="justify-content:center">${avatar(state.me.pet, 'lg')}<span style="font-size:2rem">💘</span>${avatar(data.pet.pet, 'lg')}</div><p>${esc(state.me.pet.name)} and ${esc(data.pet.pet.name)} want to sniff each other.</p><a class="btn pink" href="#/pawfile/${esc(data.pet.id)}">Visit Pawfile</a></div>`, (dialog, close) => $('a', dialog).addEventListener('click', close));
    }
    renderDeck();
  };
  function bindDrag(card) {
    let startX = null;
    let dx = 0;
    const yes = $('.stamp-yes', card);
    const no = $('.stamp-no', card);
    card.addEventListener('pointerdown', (e) => { startX = e.clientX; card.setPointerCapture(e.pointerId); card.style.transition = 'none'; });
    card.addEventListener('pointermove', (e) => {
      if (startX === null) return;
      dx = e.clientX - startX;
      card.style.transform = `translateX(${dx}px) rotate(${dx / 16}deg)`;
      yes.style.opacity = Math.max(0, dx / 90);
      no.style.opacity = Math.max(0, -dx / 90);
    });
    const end = () => {
      if (startX === null) return;
      startX = null;
      card.style.transition = 'transform .2s';
      if (Math.abs(dx) > 90) decide(dx > 0).catch((error) => toast(error.message, 'bad'));
      else { card.style.transform = ''; yes.style.opacity = 0; no.style.opacity = 0; }
      dx = 0;
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }
  actions(el, { like: () => decide(true), pass: () => decide(false) });
  renderMatches();
  renderDeck();
}

const TRANSLATIONS = {
  Bark: ['THE MAILMAN HAS RETURNED. ALERT THE KINGDOM.', 'I heard a leaf. It looked at me.', 'Excuse me, this home is under my protection.'],
  Whine: ['My bowl has been empty for an eternity (eleven minutes).', 'You left the room and I have never known such loss.', 'I require one (1) cheese, immediately.'],
  Howl: ['Calling all moon wolves. Dinner is late.', 'This is my new album. It drops at 3AM.', 'A siren sang to me and I sang back.'],
  Meow: ['Servant, the water in this glass is old.', 'Open this door so I can stand and stare at it.', 'I have scheduled your wake-up for 4:45AM.'],
  Purr: ['You may continue. For now.', 'I have decided not to destroy the curtains today.', 'This lap has been approved by management.'],
  Chirp: ['Repeating your secrets to the neighbours now.', 'Seed quality has declined. I am writing a review.', 'Tweet tweet. That means pay me.'],
  'Tail wag': ['BEST DAY OF MY LIFE. AGAIN.', 'You came back from the bathroom! A miracle!', 'I love you, I love this stick, I love everything.'],
};

export function translator(el) {
  const sounds = Object.keys(TRANSLATIONS);
  let sound = sounds[0];
  let line = '';
  el.innerHTML = `${pageHead('Bark Translator', 'A completely unscientific look inside your pet\'s brain. For laughs only.')}
    <div class="card stack" style="max-width:680px;margin:auto">
      <div class="pills">${sounds.map((s) => `<button class="pill ${s === sound ? 'on' : ''}" data-a="sound" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="translator-output vibe-${esc(state.me.pet.aura)}" id="output" aria-live="polite">Pick a sound and press Translate</div>
      <div class="row"><button class="btn pink grow" data-a="translate">🔮 Translate</button><button class="btn lime grow" data-a="share" disabled id="shareLine">📣 Post it</button></div>
    </div>`;
  actions(el, {
    sound(button) {
      sound = button.dataset.s;
      $$('.pill', el).forEach((p) => p.classList.toggle('on', p === button));
    },
    translate() {
      const options = TRANSLATIONS[sound].filter((t) => t !== line);
      line = options[Math.floor(Math.random() * options.length)];
      $('#output', el).textContent = `“${line}”`;
      $('#shareLine', el).disabled = false;
    },
    async share() {
      if (!line) return;
      const { earned } = await api('/api/posts', { method: 'POST', body: { text: `🔮 Bark Translator says: "${line}"`, art: '🔮', vibe: state.me.pet.aura } });
      toast('Posted to your Dreamfeed!');
      reward(earned);
    },
  });
}

export async function quests(el) {
  el.innerHTML = loading();
  const [{ me }, { pets }] = await Promise.all([api('/api/me'), api('/api/pets')]);
  state.me = me;
  const top = [...pets].filter((p) => p.role !== 'pawther').sort((a, b) => b.treats - a.treats).slice(0, 6);
  el.innerHTML = `${pageHead('Daily Quests', 'Earn Treats, unlock badges, and spend Treats in the Treat Bazaar.', `<span class="btn sun" style="cursor:default">🍖 ${me.treats} Treats</span>`)}
    <div class="two-col">
      <section class="card stack"><h2>Today</h2>${me.quests.map((q) => `<a class="quest ${q.done ? 'done' : ''}" href="${esc(q.href)}"><span style="font-size:1.45rem">${q.emoji}</span><div class="grow"><b>${esc(q.title)}</b><div class="small">${q.count}/${q.goal} · +${q.reward} Treats</div></div><span>${q.done ? '✅' : '→'}</span></a>`).join('')}</section>
      <div class="stack-lg">
        <section class="card stack"><h2>Your Badges</h2><div class="badge-grid">${me.badges.length ? me.badges.map((b) => `<span class="chip">${b.emoji} ${esc(b.name)}</span>`).join('') : '<span class="muted small">Finish quests to earn your first badge.</span>'}</div></section>
        <section class="card stack"><h2>Top Treat Earners</h2>${top.map((p, i) => `<a class="row" style="text-decoration:none;flex-wrap:nowrap" href="#/pawfile/${esc(p.id)}"><b style="width:22px">${i + 1}</b>${avatar(p.pet, 'sm')}<span class="grow">${esc(p.pet.name)}</span><b>🍖 ${p.treats}</b></a>`).join('')}</section>
      </div>
    </div>`;
}

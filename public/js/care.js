// Paw School, Pawramedic, Pet Care Unit, Health Vault and Pawsitters.
import { $, $$, actions, api, empty, esc, forms, loading, locate, modal, money, pageHead, reward, state, toast } from './core.js';

export async function school(el) {
  el.innerHTML = loading('Opening Paw School…');
  const { lessons } = await api('/api/lessons');
  const playlists = ['All', ...new Set(lessons.map((l) => l.playlist))];
  let filter = 'All';
  let current = lessons[0];
  const doneSet = () => new Set(state.me?.lessonsDone || []);

  const render = () => {
    const done = doneSet();
    const visible = lessons.filter((l) => filter === 'All' || l.playlist === filter);
    const search = `https://www.youtube.com/results?search_query=${encodeURIComponent(current.search)}`;
    el.innerHTML = `${pageHead('Paw School', 'Bite-size pet care you can do at home.')}
      <div class="school-layout">
        <section class="card player">
          ${current.videoId
            ? `<div class="player-screen video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(current.videoId)}" title="${esc(current.title)}" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`
            : `<div class="player-screen vibe-${['cotton', 'cosmic', 'mango', 'mint'][lessons.indexOf(current) % 4]}"><span>${esc(current.emoji)}</span></div>`}
          <div class="stack" style="padding:18px">
            <div class="row between"><h2>${esc(current.title)}</h2><span class="chip">${esc(current.playlist)} · ${esc(current.duration)}</span></div>
            <ol class="steps">${current.steps.map((s) => `<li><span>${esc(s)}</span></li>`).join('')}</ol>
            <div class="row">
              <button class="btn ${done.has(current.id) ? '' : 'lime'}" data-a="complete" ${done.has(current.id) ? 'disabled' : ''}>${done.has(current.id) ? '✅ Completed' : '🎓 Mark complete'}</button>
              ${current.videoId ? '' : `<a class="btn" href="${esc(search)}" target="_blank" rel="noopener noreferrer">▶ Find videos on YouTube</a>`}
            </div>
            <p class="small muted">General education only. Ask your vet about your pet's specific needs.</p>
          </div>
        </section>
        <aside class="card stack">
          <div class="row between"><h2>Playlist</h2><span class="chip">${done.size}/${lessons.length}</span></div>
          <div class="progress" role="progressbar" aria-valuenow="${done.size}" aria-valuemax="${lessons.length}" aria-label="Lessons complete"><i style="width:${(done.size / lessons.length) * 100}%"></i></div>
          <div class="pills">${playlists.map((p) => `<button class="pill ${p === filter ? 'on' : ''}" data-a="filter" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div>
          <div class="playlist">${visible.map((l) => `<button class="track ${l.id === current.id ? 'on' : ''}" data-a="pick" data-id="${esc(l.id)}"><span class="track-ico">${done.has(l.id) ? '✅' : esc(l.emoji)}</span><span class="grow"><b>${esc(l.title)}</b><span class="small" style="display:block">${esc(l.duration)}</span></span></button>`).join('')}</div>
        </aside>
      </div>`;
  };
  actions(el, {
    pick(button) { current = lessons.find((l) => l.id === button.dataset.id); render(); scrollTo({ top: 0, behavior: 'smooth' }); },
    filter(button) { filter = button.dataset.p; render(); },
    async complete() {
      const { me, earned } = await api(`/api/lessons/${current.id}/complete`, { method: 'POST' });
      state.me = me;
      toast('Lesson complete!');
      reward(earned);
      render();
    },
  });
  render();
}

const formatReply = (value) => {
  const lines = esc(value).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split('\n');
  let html = '';
  let list = false;
  for (const line of lines) {
    const bullet = line.match(/^\s*[-•]\s+(.*)/);
    if (bullet) { if (!list) { html += '<ul>'; list = true; } html += `<li>${bullet[1]}</li>`; continue; }
    if (list) { html += '</ul>'; list = false; }
    html += line.trim() ? `<p>${line}</p>` : '';
  }
  return list ? `${html}</ul>` : html;
};

const triageCard = (result) => {
  if (!result?.cards?.length) return '';
  return `<div class="triage ${esc(result.level)}" role="alert">
    <div class="triage-level">${result.level === 'red' ? '🚨 Emergency: contact a vet now' : '⚠️ Urgent: call a vet today'}</div>
    ${result.cards.map((card) => `<div><b>${esc(card.title)}</b><ul>${card.doNow.map((s) => `<li>${esc(s)}</li>`).join('')}${card.avoid.map((s) => `<li><b>Avoid:</b> ${esc(s.replace(/^Do not /, 'do not '))}</li>`).join('')}</ul></div>`).join('')}
    ${result.poison ? '<div class="small"><b>US poison lines:</b> <a href="tel:+18884264435">ASPCA 888-426-4435</a> · <a href="tel:+18557647661">Pet Poison Helpline 855-764-7661</a> (fees may apply)</div>' : ''}
    <button class="btn sm" style="justify-self:start" data-a="vets">📍 Find vets near me</button>
  </div>`;
};

export function placeCard(place, kind) {
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lon}`;
  const subject = (type) => `mailto:${encodeURIComponent(place.email)}?subject=${encodeURIComponent(`${type} enquiry from PAWST`)}&body=${encodeURIComponent(`Hello ${place.name},\n\nI found you on PAWST and would like to ask about ${type.toLowerCase()}.\n\nThank you!`)}`;
  return `<article class="card stack" style="gap:6px">
    <div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><h3>${esc(place.name)}</h3><span class="chip info">${place.km} km</span></div>
    ${place.address ? `<p class="small muted">${esc(place.address)}</p>` : ''}${place.hours ? `<p class="small muted">🕒 ${esc(place.hours)}</p>` : ''}
    <div class="place-actions">
      ${place.phone ? `<a class="btn sm mint" href="tel:${esc(place.phone.replace(/[^\d+]/g, ''))}">📞 Call</a>` : ''}
      <a class="btn sm blue" href="${esc(directions)}" target="_blank" rel="noopener noreferrer">🧭 Directions</a>
      ${place.website ? `<a class="btn sm" href="${esc(place.website)}" target="_blank" rel="noopener noreferrer">🌐 ${kind === 'ngo' ? 'Donate / Website' : 'Website'}</a>` : ''}
      ${kind === 'ngo' && place.email ? `<a class="btn sm pink" href="${esc(subject('Volunteering'))}">🙋 Volunteer</a><a class="btn sm lime" href="${esc(subject('Adoption'))}">🏡 Adopt</a><a class="btn sm sun" href="${esc(subject('Donation'))}">💛 Donate</a>` : ''}
    </div>
  </article>`;
}

export function pawramedic(el) {
  const history = [];
  const guest = !state.me;
  el.innerHTML = `${pageHead('🚑 Pawramedic', 'AI first-aid guidance when something feels wrong. It does not replace a vet.', guest ? '<a class="btn" href="#/">← Back</a>' : '')}
    <div class="er-layout">
      <section class="card chat" aria-label="Pawramedic chat">
        <div class="chat-log" id="log" aria-live="polite">
          <div class="msg bot"><p><b>I'm Pawramedic.</b> Tell me what's happening with your pet.</p><p>If your pet is not breathing, collapsed, bleeding heavily or having a seizure, go to an emergency vet now.</p></div>
        </div>
        <div class="quick">${['Ate chocolate', 'Having a seizure', 'Trouble breathing', 'Vomiting', 'Hit by a vehicle', 'Heatstroke'].map((q) => `<button class="pill" data-a="quick" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <form class="chat-form" data-f="send"><textarea name="message" maxlength="1500" required placeholder="Example: my dog ate grapes 20 minutes ago" aria-label="Describe the problem"></textarea><button class="btn red" type="submit">Send</button></form>
      </section>
      <aside class="stack">
        <div class="card stack" style="background:var(--red);color:#fff"><h2>Need a vet now?</h2><p class="small">Find the closest clinics. Call before you leave.</p><button class="btn block" style="color:var(--on-bright);background:var(--paper)" data-a="vets">📍 Find vets near me</button>
          <form class="row" data-f="city" style="flex-wrap:nowrap"><input name="q" required maxlength="80" placeholder="Or enter city" aria-label="City" style="color:var(--text)"><button class="btn sm" style="color:var(--on-bright);background:var(--paper)" type="submit">Go</button></form></div>
        <div class="stack" id="vetResults"></div>
        <div class="card small muted">${state.config.ai ? 'Pawramedic uses Claude for follow-up questions. Red-flag rules run first.' : 'AI chat is off until an API key is added. Built-in red-flag first-aid rules are active.'} Do not share personal details in the chat.</div>
      </aside>
    </div>`;
  const log = $('#log', el);
  const add = (html, cls) => {
    const node = document.createElement('div');
    if (cls) node.className = cls;
    node.innerHTML = html;
    const wrapped = cls ? node : node.firstElementChild;
    log.append(wrapped);
    log.scrollTop = log.scrollHeight;
    return wrapped;
  };
  const send = async (message) => {
    const clean = message.trim();
    if (!clean) return;
    add(esc(clean), 'msg me');
    history.push({ role: 'user', content: clean });
    const waiting = add('<span class="typing" aria-label="Pawramedic is thinking"><i></i><i></i><i></i></span>', 'msg bot');
    try {
      const data = await api('/api/emergency', { method: 'POST', body: { messages: history } });
      waiting.remove();
      if (data.triage?.cards?.length) add(triageCard(data.triage));
      add(formatReply(data.reply), 'msg bot');
      if (data.degraded) add('<p class="small">AI is unavailable right now, so this is built-in first-aid guidance.</p>', 'msg bot');
      history.push({ role: 'assistant', content: data.reply });
    } catch (error) {
      waiting.remove();
      history.pop();
      add(`<p><b>I couldn't respond.</b> ${esc(error.message)}</p><p>If this is urgent, call a vet now.</p>`, 'msg bot');
    }
  };
  const showVets = async ({ lat, lon }) => {
    const box = $('#vetResults', el);
    box.innerHTML = loading('Finding clinics…');
    try {
      const { places } = await api(`/api/nearby?kind=vet&lat=${lat}&lon=${lon}`);
      box.innerHTML = places.length ? places.slice(0, 6).map((p) => placeCard(p, 'vet')).join('') : `<div class="card">${empty('🗺️', 'No clinics found on the map nearby.')}<a class="btn block" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/emergency+vet/@${lat},${lon},12z">Search Google Maps</a></div>`;
    } catch (error) {
      box.innerHTML = `<div class="card stack"><p>${esc(error.message)}</p><a class="btn block" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/emergency+vet/@${lat},${lon},12z">Search Google Maps</a></div>`;
    }
  };
  actions(el, {
    quick: (button) => send(button.dataset.q),
    async vets() {
      const cityInput = $('form[data-f=city] input', el);
      cityInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('Finding your location…');
      try {
        await showVets(await locate());
        $('#vetResults', el).scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (error) {
        cityInput.focus();
        throw error;
      }
    },
  });
  forms(el, {
    async send(values, form) { form.reset(); await send(values.message); },
    async city(values) {
      const place = await api(`/api/geocode?q=${encodeURIComponent(values.q)}`);
      await showVets(place);
    },
  });
  $('textarea', el).addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.target.form.requestSubmit(); }
  });
}

export async function unit(el) {
  el.innerHTML = loading('Opening Pet Care Unit…');
  const [{ vets }, { consults }] = await Promise.all([api('/api/vets'), api('/api/consults')]);
  const now = new Date(Date.now() + 3_600_000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  el.innerHTML = `${pageHead('🩺 Pet Care Unit', 'Private video calls between you and a vet, right in your browser.', '<button class="btn lime" data-a="instant">🎥 Start a video room</button>')}
    <div class="stack-lg">
      <div class="notice"><span>⚠️</span><span>Vets marked Sample are placeholders. For a real consult, start a room and send the link to your own vet. PAWTHER can add verified vets.</span></div>
      <form class="card row" data-f="join"><b>Have a call link or code?</b><input class="grow" style="flex:1 1 200px;width:auto" name="code" required placeholder="Paste room code" aria-label="Room code"><button class="btn blue" type="submit">Join call</button></form>
      <div class="grid wide">${vets.map((v) => `<article class="card stack"><div class="list-card"><span class="avatar lg aura-mint" aria-hidden="true">${esc(v.emoji)}</span><div class="grow"><h3>${esc(v.name)}</h3><p class="small muted">${esc(v.specialty)} · ${esc(v.treats)}</p><p class="small muted">${Number(v.years)} yrs experience</p>${v.sample ? '<span class="chip sample">Sample</span>' : '<span class="chip good">Added by PAWTHER</span>'}</div></div><button class="btn pink block" data-a="book" data-id="${esc(v.id)}" data-name="${esc(v.name)}">Book a consult</button></article>`).join('')}</div>
      <section class="card stack"><h2>Your Consults</h2>${consults.length ? consults.map((c) => `<div class="vault-row"><div class="grow"><b>${esc(c.vetName)}</b>${c.sample ? ' <span class="chip sample">Sample</span>' : ''}<div class="small muted">${esc(new Date(c.when).toLocaleString())} · ${esc(c.reason)}</div></div><a class="btn sm lime" href="#/call/${esc(c.room)}">Enter room</a></div>`).join('') : '<p class="muted small">No consults booked yet.</p>'}</section>
    </div>`;
  actions(el, {
    async instant() { const { code } = await api('/api/rooms', { method: 'POST', body: {} }); location.hash = `#/call/${code}`; },
    book(button) {
      modal(`Book ${esc(button.dataset.name)}`, `<form class="stack" id="bookForm"><label class="field">Date and time<input type="datetime-local" name="when" min="${now}" required></label><label class="field">What's going on?<textarea name="reason" maxlength="240" required></textarea></label><button class="btn pink block" type="submit">Book and create room</button></form>`, (dialog, close) => {
        $('#bookForm', dialog).addEventListener('submit', async (event) => {
          event.preventDefault();
          try {
            await api('/api/consults', { method: 'POST', body: { vetId: button.dataset.id, ...Object.fromEntries(new FormData(event.target)) } });
            close();
            toast('Consult booked. Your room is ready.');
            await unitRefresh(el);
          } catch (error) { toast(error.message, 'bad'); }
        });
      });
    },
  });
  forms(el, {
    join(values) {
      const code = values.code.trim().match(/[a-f0-9]{16}/i)?.[0];
      if (!code) throw new Error('That room code does not look right.');
      location.hash = `#/call/${code.toLowerCase()}`;
    },
  });
}
async function unitRefresh(el) {
  const fresh = el.cloneNode(false);
  el.replaceWith(fresh);
  await unit(fresh);
}

export async function call(el, code) {
  let info;
  try {
    info = await api(`/api/rooms/${encodeURIComponent(code)}`);
    if (info.full) throw new Error('This call already has two participants.');
  } catch (error) {
    el.innerHTML = `${pageHead('🩺 Pet Care Unit', '')}<div class="card">${empty('🔒', error.message)}<a class="btn block" href="#/${state.me ? 'unit' : ''}">Go back</a></div>`;
    return undefined;
  }
  el.innerHTML = `${pageHead('🩺 Consult Room', 'Share the invite link with your vet. Only two people can join.', '<button class="btn sun" data-a="invite">🔗 Copy invite</button>')}
    <div class="call-stage"><video id="remote" autoplay playsinline></video><div class="call-wait" id="wait"><span>🐾</span><b id="status">Asking for camera and microphone…</b></div><video class="call-self" id="self" autoplay playsinline muted></video></div>
    <div class="call-controls"><button class="btn" data-a="mic" id="micBtn">🎙️ Mute</button><button class="btn" data-a="cam" id="camBtn">📷 Camera off</button><button class="btn red" data-a="leave">Leave call</button></div>`;

  const status = (message) => { $('#status', el).textContent = message; $('#wait', el).classList.remove('hidden'); };
  const remote = $('#remote', el);
  let stream = null;
  let events = null;
  let pc = null;
  let peerId = null;
  let pendingIce = [];
  let closed = false;

  const signal = (payload) => api(`/api/rooms/${code}/signal`, { method: 'POST', body: { peerId, ...payload } }).catch(() => {});
  const makePeer = () => {
    pc?.close();
    pendingIce = [];
    pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const kinds = new Set();
    stream?.getTracks().forEach((track) => { pc.addTrack(track, stream); kinds.add(track.kind); });
    for (const kind of ['audio', 'video']) if (!kinds.has(kind)) pc.addTransceiver(kind, { direction: 'recvonly' });
    pc.ontrack = (event) => { remote.srcObject = event.streams[0] || new MediaStream([event.track]); };
    pc.onicecandidate = (event) => { if (event.candidate) signal({ candidate: event.candidate }); };
    pc.onconnectionstatechange = () => {
      el.dataset.rtc = pc.connectionState;
      if (pc.connectionState === 'connected') $('#wait', el).classList.add('hidden');
      if (pc.connectionState === 'failed') status('Connection failed. Both people may need a different network.');
    };
  };
  const leave = () => {
    if (closed) return;
    closed = true;
    events?.close();
    pc?.close();
    stream?.getTracks().forEach((track) => track.stop());
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    $('#self', el).srcObject = stream;
  } catch {
    $('#self', el).classList.add('hidden');
    $('#micBtn', el).disabled = true;
    $('#camBtn', el).disabled = true;
    toast('No camera or mic access. You can still see and hear the other person.', 'bad');
  }
  if (closed || !el.isConnected) { leave(); return undefined; }

  makePeer();
  status('Waiting for the other person to join…');
  events = new EventSource(`/api/rooms/${code}/events`);
  events.addEventListener('hello', (event) => { peerId = JSON.parse(event.data).peerId; });
  events.addEventListener('peer-joined', async () => {
    makePeer();
    status('Connecting…');
    await pc.setLocalDescription(await pc.createOffer());
    signal({ sdp: pc.localDescription });
  });
  events.addEventListener('peer-left', () => {
    remote.srcObject = null;
    makePeer();
    status('The other person left. Waiting for them to return…');
  });
  events.addEventListener('signal', async (event) => {
    const message = JSON.parse(event.data);
    try {
      if (message.sdp) {
        await pc.setRemoteDescription(message.sdp);
        for (const candidate of pendingIce) await pc.addIceCandidate(candidate);
        pendingIce = [];
        if (message.sdp.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          signal({ sdp: pc.localDescription });
        }
      } else if (message.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(message.candidate);
        else pendingIce.push(message.candidate);
      }
    } catch (error) { console.error('Call signal failed', error); }
  });
  events.onerror = () => { if (!closed && events.readyState === EventSource.CLOSED) status('Lost connection to the call. Refresh to retry.'); };

  actions(el, {
    async invite() {
      const url = `${location.origin}/#/call/${code}`;
      try { await navigator.clipboard.writeText(url); toast('Invite link copied!'); } catch { prompt('Copy this invite link:', url); }
    },
    mic(button) {
      const track = stream?.getAudioTracks()[0];
      if (!track) return;
      track.enabled = !track.enabled;
      button.textContent = track.enabled ? '🎙️ Mute' : '🔇 Unmute';
    },
    cam(button) {
      const track = stream?.getVideoTracks()[0];
      if (!track) return;
      track.enabled = !track.enabled;
      button.textContent = track.enabled ? '📷 Camera off' : '📷 Camera on';
    },
    leave() { leave(); location.hash = state.me ? '#/unit' : '#/'; },
  });
  return leave;
}

export async function vault(el) {
  const render = async () => {
    const { records } = await api('/api/vault');
    const today = new Date().toISOString().slice(0, 10);
    const soon = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const status = (r) => (!r.due ? '' : r.due < today ? '<span class="chip bad">Overdue</span>' : r.due <= soon ? '<span class="chip warn">Due soon</span>' : '<span class="chip good">On track</span>');
    const overdue = records.filter((r) => r.due && r.due < today).length;
    $('#records', el).innerHTML = `${overdue ? `<div class="notice danger"><span>⏰</span><span>${overdue} ${overdue === 1 ? 'item is' : 'items are'} overdue. Check with your vet.</span></div>` : ''}
      ${records.length ? records.map((r) => `<div class="vault-row"><span style="font-size:1.4rem">${{ Vaccine: '💉', Medicine: '💊', Deworming: '🪱', 'Vet visit': '🩺' }[r.type] || '📋'}</span><div class="grow"><b>${esc(r.name)}</b> ${status(r)}<div class="small muted">${esc(r.type)}${r.given ? ` · Given ${esc(r.given)}` : ''}${r.due ? ` · Due ${esc(r.due)}` : ''}${r.notes ? ` · ${esc(r.notes)}` : ''}</div></div><button class="btn sm" data-a="remove" data-id="${esc(r.id)}" aria-label="Delete ${esc(r.name)}">🗑️</button></div>`).join('') : empty('🛡️', 'Add your first vaccine or medicine.')}`;
  };
  el.innerHTML = `${pageHead('🛡️ Health Vault', `Keep ${esc(state.me.pet.name)}'s care records and due dates in one place.`)}
    <div class="two-col">
      <form class="card stack" data-f="add"><h2>Add a record</h2><div class="form-grid">
        <label class="field">Type<select name="type"><option>Vaccine</option><option>Medicine</option><option>Deworming</option><option>Vet visit</option><option>Other</option></select></label>
        <label class="field">Name<input name="name" required maxlength="60" placeholder="Rabies booster"></label>
        <label class="field">Date given<input type="date" name="given"></label><label class="field">Next due<input type="date" name="due"></label>
        <label class="field full">Notes<input name="notes" maxlength="200" placeholder="Clinic, batch number, or anything useful"></label></div>
        <button class="btn pink block" type="submit">Save to vault</button></form>
      <section class="card stack"><h2>Records</h2><div class="stack" id="records">${loading()}</div></section>
    </div>`;
  actions(el, {
    async remove(button) {
      if (!confirm('Delete this record? This cannot be undone.')) return;
      await api(`/api/vault/${button.dataset.id}`, { method: 'DELETE' });
      await render();
    },
  });
  forms(el, {
    async add(values, form) {
      const { earned } = await api('/api/vault', { method: 'POST', body: values });
      form.reset();
      toast('Saved to Health Vault.');
      reward(earned);
      await render();
    },
  });
  await render();
}

export async function sitters(el) {
  el.innerHTML = loading('Finding Pawsitters…');
  const [{ caretakers }, { bookings }] = await Promise.all([api('/api/caretakers'), api('/api/bookings')]);
  const services = ['All', ...new Set(caretakers.flatMap((c) => c.services))];
  let filter = 'All';
  let city = '';
  const today = new Date().toISOString().slice(0, 10);
  const renderList = () => {
    const visible = caretakers.filter((c) => (filter === 'All' || c.services.includes(filter)) && c.city.toLowerCase().includes(city));
    $('#sitterList', el).innerHTML = visible.length ? visible.map((c) => `<article class="card stack"><div class="list-card"><span class="avatar lg aura-cotton" aria-hidden="true">${esc(c.emoji)}</span><div class="grow"><h3>${esc(c.name)}</h3><p class="small muted">📍 ${esc(c.city)}${c.rating ? ` · ⭐ ${Number(c.rating).toFixed(1)}` : ''}</p>${c.sample ? '<span class="chip sample">Sample</span>' : '<span class="chip good">Approved by PAWTHER</span>'}</div></div><p class="small">${esc(c.bio)}</p><div class="row">${c.services.map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div><div class="row between"><span class="price">${money(c.rate)}<span class="small muted"> /visit</span></span><button class="btn pink sm" data-a="hire" data-id="${esc(c.id)}">Hire</button></div></article>`).join('') : `<div class="card">${empty('🔎', 'No caretakers match that search.')}</div>`;
  };
  el.innerHTML = `${pageHead('🧑‍🍼 Pawsitters', 'Hire a trusted caretaker for walks, visits, day care or boarding.', '<button class="btn lime" data-a="apply">Become a Pawsitter</button>')}
    <div class="stack-lg">
      <div class="notice"><span>⚠️</span><span>Listings marked Sample are fictional, so their requests won't reach anyone. Always meet a caretaker and check references first.</span></div>
      <div class="card stack"><input id="citySearch" placeholder="Filter by city" aria-label="Filter by city"><div class="pills">${services.map((s) => `<button class="pill ${s === filter ? 'on' : ''}" data-a="service" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>
      <div class="grid wide" id="sitterList"></div>
      <section class="card stack"><h2>Your Requests</h2><div class="stack" id="myBookings">${bookings.length ? bookings.map(bookingRow).join('') : '<p class="muted small">No requests yet.</p>'}</div></section>
    </div>`;
  $('#citySearch', el).addEventListener('input', (event) => { city = event.target.value.trim().toLowerCase(); renderList(); });
  actions(el, {
    service(button) {
      filter = button.dataset.s;
      $$('.pill', el).forEach((p) => p.classList.toggle('on', p === button));
      renderList();
    },
    hire(button) {
      const sitter = caretakers.find((c) => c.id === button.dataset.id);
      modal(`Hire ${esc(sitter.name)}`, `<form class="stack" id="hireForm">${sitter.sample ? '<div class="notice"><span>⚠️</span><span>This is a sample listing, so this creates a test request only.</span></div>' : sitter.contact ? `<div class="notice info"><span>📞</span><span>Caretaker contact: ${esc(sitter.contact)}</span></div>` : ''}
        <label class="field">Service<select name="service">${sitter.services.map((s) => `<option>${esc(s)}</option>`).join('')}</select></label><label class="field">Date<input type="date" name="date" min="${today}" required></label><label class="field">Your phone or email<input name="contact" required maxlength="80"></label><label class="field">Notes about your pet<textarea name="notes" maxlength="240"></textarea></label><button class="btn pink block" type="submit">Send request</button></form>`, (dialog, close) => {
        $('#hireForm', dialog).addEventListener('submit', async (event) => {
          event.preventDefault();
          try {
            const { booking } = await api(`/api/caretakers/${sitter.id}/book`, { method: 'POST', body: Object.fromEntries(new FormData(event.target)) });
            close();
            toast('Request saved.');
            const box = $('#myBookings', el);
            if (!box.querySelector('.vault-row')) box.innerHTML = '';
            box.insertAdjacentHTML('afterbegin', bookingRow(booking));
          } catch (error) { toast(error.message, 'bad'); }
        });
      });
    },
    apply() {
      modal('Become a Pawsitter', `<form class="stack" id="applyForm"><div class="form-grid"><label class="field">Display name<input name="name" required maxlength="60"></label><label class="field">City<input name="city" required maxlength="40"></label><label class="field">Rate per visit<input type="number" name="rate" min="50" max="20000" required></label><label class="field">Public contact<input name="contact" required maxlength="80" placeholder="Shown to pet owners"></label><label class="field full">About you<textarea name="bio" required maxlength="240"></textarea></label></div><fieldset class="row" style="border:0;padding:0;margin:0"><legend class="small" style="font-weight:900">Services</legend>${['Walking', 'Day care', 'Home visits', 'Boarding', 'Overnight', 'Training'].map((s) => `<label class="row small" style="gap:4px"><input type="checkbox" name="services" value="${s}">${s}</label>`).join('')}</fieldset><button class="btn lime block" type="submit">Send to PAWTHER</button></form>`, (dialog, close) => {
        $('#applyForm', dialog).addEventListener('submit', async (event) => {
          event.preventDefault();
          const data = new FormData(event.target);
          try {
            await api('/api/caretakers/apply', { method: 'POST', body: { ...Object.fromEntries(data), services: data.getAll('services') } });
            close();
            toast('Application sent to PAWTHER.');
          } catch (error) { toast(error.message, 'bad'); }
        });
      });
    },
  });
  renderList();
}
const bookingRow = (b) => `<div class="vault-row"><div class="grow"><b>${esc(b.caretakerName)}</b>${b.sample ? ' <span class="chip sample">Test</span>' : ''}<div class="small muted">${esc(b.service)} · ${esc(b.date)}</div></div><span class="chip info">${esc(b.status)}</span></div>`;

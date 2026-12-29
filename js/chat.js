// ===== Early chat: one open chat for everyone, a room per profession, private messages =====
// Needs accounts (Supabase, js/config.js). Who may read what is enforced by the database
// rules in supabase/schema.sql, not here. Message text is always escaped.

const CHAT_PAGE = 60;
const CHAT = { tab: 'rooms', pane: 'chat', rooms: [], convs: [], msgs: [], more: false, find: '', found: null, drafts: new Map(), inbox: null, draw: 0 };

const chatKey = c => `${c.kind}:${c.id}`;
const sameChat = (a, b) => Boolean(a && b && chatKey(a) === chatKey(b));
const chatCol = c => (c.kind === 'room' ? 'room_id' : 'conversation_id');

// ---------- Open a chat ----------
async function messagePerson(id) {
  if (!signedIn()) return openSignIn();
  const me = COMMUNITY.user.id;
  if (id === me) return;
  const [a, b] = me < id ? [me, id] : [id, me];
  const find = () => COMMUNITY.sb.from('conversations').select('*').eq('user_a', a).eq('user_b', b).maybeSingle();
  let { data } = await find();
  if (!data) {
    const res = await COMMUNITY.sb.from('conversations').insert({ user_a: a, user_b: b }).select().single();
    data = res.data || (await find()).data; // the other person may have opened it a moment earlier
    if (!data) return showToast(t('Could not start the chat: {x}', { x: res.error ? res.error.message : '' }));
  }
  CHAT.find = '';
  CHAT.found = null;
  CHAT.tab = 'dms';
  CHAT.pane = 'chat';
  COMMUNITY.chat = { kind: 'dm', id: data.id, other: id };
  if (document.body.dataset.page === 'chat') renderChat();
  else showView('chat');
}

function openChat(chat) {
  COMMUNITY.chat = chat;
  CHAT.pane = 'chat';
  renderChat();
}
function openRoom(id) { openChat({ kind: 'room', id }); }
function openConversation(id, other) { openChat({ kind: 'dm', id, other }); }
function setChatTab(tab) { CHAT.tab = tab; CHAT.pane = 'list'; drawSide(); setPane(); }
function backToChats() { CHAT.pane = 'list'; setPane(); }
function setPane() { const el = document.querySelector('.chat'); if (el) el.dataset.pane = CHAT.pane; }

function leaveChannel() {
  if (!COMMUNITY.channel) return;
  COMMUNITY.sb.removeChannel(COMMUNITY.channel);
  COMMUNITY.channel = null;
}

async function namesFor(ids) {
  const missing = [...new Set(ids)].filter(id => id && !COMMUNITY.names.has(id));
  if (!missing.length) return;
  const { data } = await COMMUNITY.sb.from('profiles').select('id, full_name').in('id', missing);
  for (const p of data || []) COMMUNITY.names.set(p.id, p.full_name || t('Early member'));
  for (const id of missing) if (!COMMUNITY.names.has(id)) COMMUNITY.names.set(id, t('Early member'));
}

function roomName(r) {
  if (r.id === 'general') return t('Open chat');
  return LANG === 'he' ? roleName(r.id) || r.name : r.name;
}

// ---------- Unread private messages (read times are kept on this device) ----------
const readTimes = () => store('chatRead.' + COMMUNITY.user.id, {});
const convOther = c => (c.user_a === COMMUNITY.user.id ? c.user_b : c.user_a);
const isUnread = c => c.last_at > c.created_at && c.last_at > (readTimes()[c.id] || '') && !COMMUNITY.blocks.has(convOther(c));

function markRead(id, at) {
  const times = readTimes();
  if (at && !(times[id] >= at)) persist('chatRead.' + COMMUNITY.user.id, { ...times, [id]: at });
  drawBadge();
}

function drawBadge() {
  const n = signedIn() ? CHAT.convs.filter(isUnread).length : 0;
  document.querySelectorAll('[data-chat-badge]').forEach(el => { el.hidden = !n; el.textContent = n || ''; });
}

async function loadConversations() {
  const { data, error } = await COMMUNITY.sb.from('conversations').select('*').order('last_at', { ascending: false }).limit(50);
  if (error) return;
  CHAT.convs = data || [];
  await namesFor(CHAT.convs.map(convOther));
  drawBadge();
}

// Runs on sign-in and sign-out: keeps the unread badge live on every page.
async function watchInbox() {
  if (CHAT.inbox) COMMUNITY.sb.removeChannel(CHAT.inbox);
  CHAT.inbox = null;
  if (!signedIn()) {
    Object.assign(CHAT, { convs: [], msgs: [], found: null, find: '' });
    CHAT.drafts.clear();
    COMMUNITY.chat = null;
    drawBadge();
    return;
  }
  CHAT.inbox = COMMUNITY.sb.channel('inbox')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, async () => {
      await loadConversations();
      const cur = COMMUNITY.chat;
      const open = cur && cur.kind === 'dm' && document.body.dataset.page === 'chat' && CHAT.convs.find(c => c.id === cur.id);
      if (open && !document.hidden && atBottom()) markRead(open.id, open.last_at);
      drawSide();
    })
    .subscribe();
  await loadConversations();
}

// ---------- Drawing ----------
async function renderChat() {
  const el = document.getElementById('chatBody');
  if (!el) return;
  if (!signedIn()) {
    el.innerHTML = signInGate('Sign in to join the chat');
    return;
  }
  const draw = ++CHAT.draw;
  saveDraft();
  const [{ data: rooms }] = await Promise.all([COMMUNITY.sb.from('rooms').select('*').order('sort'), loadConversations()]);
  if (draw !== CHAT.draw || !signedIn()) return;
  CHAT.rooms = rooms || [];
  if (!COMMUNITY.chat) COMMUNITY.chat = { kind: 'room', id: 'general' };
  const cur = COMMUNITY.chat;
  if (cur.kind === 'dm') await namesFor([cur.other]);
  if (draw !== CHAT.draw) return;
  const room = CHAT.rooms.find(r => r.id === cur.id);
  const title = cur.kind === 'room' ? (room ? roomName(room) : t('Room')) : COMMUNITY.names.get(cur.other) || t('Private chat');

  el.innerHTML = `
    <div class="chat" data-pane="${CHAT.pane}">
      <aside class="chat-side" id="chatSide"></aside>
      <section class="chat-main">
        <header class="chat-head">
          <span class="flex items-center gap-2 min-w-0">
            <button class="chat-back" ${act('backToChats')} aria-label="${escapeHtml(t('Back to all chats'))}">←</button>
            <b class="truncate" dir="auto">${escapeHtml(title)}</b>
          </span>
          ${cur.kind === 'dm'
            ? `<span class="flex items-center gap-3"><span class="text-sm text-subtle hidden sm:inline">${t('Only the two of you can see this.')}</span><button class="btn-ghost text-sm" ${act('openPerson', cur.other)}>${t('View profile')}</button></span>`
            : `<span class="text-sm text-subtle">${t('Be kind. No CVs or phone numbers in public rooms.')}</span>`}
        </header>
        <div id="chatMessages" class="chat-messages" role="log" aria-live="polite" tabindex="0" aria-label="${escapeHtml(title)}"><div class="skeleton"></div></div>
        <button id="chatNew" class="chat-new" hidden ${act('chatToBottom')}>${t('New messages ↓')}</button>
        <form class="chat-compose" onsubmit="sendMessage(event)">
          <input id="chatInput" class="field" maxlength="2000" data-chat="${escapeHtml(chatKey(cur))}" value="${escapeHtml(CHAT.drafts.get(chatKey(cur)) || '')}" placeholder="${escapeHtml(t('Write a message'))}" aria-label="${escapeHtml(t('Write a message'))}" autocomplete="off" dir="auto">
          <button class="btn btn-primary">${t('Send')}</button>
        </form>
      </section>
    </div>`;
  drawSide();
  document.getElementById('chatMessages').addEventListener('scroll', () => { if (atBottom()) seenBottom(); });
  await loadMessages(cur);
}

// Keep a half-written message when the chat is redrawn or another one is opened.
function saveDraft() {
  const input = document.getElementById('chatInput');
  if (input) CHAT.drafts.set(input.dataset.chat, input.value);
}

function drawSide() {
  const el = document.getElementById('chatSide');
  if (!el) return;
  const cur = COMMUNITY.chat;
  const unread = CHAT.convs.filter(isUnread).length;
  const typing = document.activeElement && document.activeElement.id === 'chatFind';
  const tab = (id, label) => `<button aria-pressed="${CHAT.tab === id}" ${act('setChatTab', id)}>${label}</button>`;
  el.innerHTML = `
    <div class="chat-tabs">${tab('rooms', t('Rooms'))}${tab('dms', t('Private') + (unread ? ` <i class="tab-badge">${unread}</i>` : ''))}</div>
    ${CHAT.tab === 'dms' ? `<div class="chat-find"><input id="chatFind" class="field" type="search" maxlength="40" value="${escapeHtml(CHAT.find)}" oninput="findMember(this.value)" placeholder="${escapeHtml(t('Search a member by name'))}" aria-label="${escapeHtml(t('New private message'))}" autocomplete="off" dir="auto"></div>` : ''}
    <div class="chat-list" id="chatList">${CHAT.tab === 'rooms' ? roomsHtml(cur) : dmsHtml(cur)}</div>`;
  if (typing) {
    const f = document.getElementById('chatFind');
    if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
  }
}

function roomsHtml(cur) {
  return CHAT.rooms.map(r => `<button class="chat-item ${cur.kind === 'room' && cur.id === r.id ? 'on' : ''}" ${act('openRoom', r.id)}><span>${r.id === 'general' ? '' : '# '}${escapeHtml(roomName(r))}</span></button>`).join('');
}

function dmsHtml(cur) {
  if (CHAT.found) {
    return CHAT.found.length
      ? CHAT.found.map(p => `<button class="chat-item" ${act('messagePerson', p.id)}><span dir="auto">${escapeHtml(p.full_name || t('Early member'))}</span></button>`).join('')
      : `<p class="text-sm text-subtle px-3 py-2">${t('No one by that name.')}</p>`;
  }
  const list = CHAT.convs.filter(c => !COMMUNITY.blocks.has(convOther(c)));
  if (!list.length) return `<p class="text-sm text-subtle px-3 py-2">${t('No private chats yet. Search a name above to start one.')}</p>`;
  return list.map(c => {
    const unread = isUnread(c);
    return `<button class="chat-item ${cur.kind === 'dm' && cur.id === c.id ? 'on' : ''} ${unread ? 'unread' : ''}" ${act('openConversation', c.id, convOther(c))}><span dir="auto">${escapeHtml(COMMUNITY.names.get(convOther(c)) || t('Early member'))}</span>${unread ? `<span class="chat-dot" role="img" aria-label="${escapeHtml(t('Unread'))}"></span>` : ''}</button>`;
  }).join('');
}

let findTimer;
function findMember(value) {
  CHAT.find = value;
  clearTimeout(findTimer);
  findTimer = setTimeout(async () => {
    const q = value.replace(/[%_\\]/g, ' ').trim();
    let found = null;
    if (q) {
      const { data } = await COMMUNITY.sb.from('profiles').select('id, full_name').neq('id', COMMUNITY.user.id).ilike('full_name', `%${q}%`).limit(20);
      found = (data || []).filter(p => !COMMUNITY.blocks.has(p.id));
    }
    if (CHAT.find !== value) return; // an older search answered late
    CHAT.found = found;
    const list = document.getElementById('chatList');
    if (list && CHAT.tab === 'dms') list.innerHTML = dmsHtml(COMMUNITY.chat);
  }, 250);
}

// ---------- Messages ----------
function dayLabel(iso) {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86400000);
  return days === 0 ? t('Today') : days === 1 ? t('Yesterday') : d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
}

function messageHtml(m) {
  const mine = m.sender_id === COMMUNITY.user.id;
  const name = COMMUNITY.names.get(m.sender_id) || t('Early member');
  const time = new Date(m.created_at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return `
    <div class="msg ${mine ? 'mine' : ''}">
      <div class="msg-meta">${mine ? '' : `<button class="msg-name" dir="auto" ${act('openPerson', m.sender_id)}>${escapeHtml(name)}</button>`}<span>${escapeHtml(time)}</span>
        ${mine ? `<button class="msg-tool" ${act('deleteMessage', m.id)} aria-label="${escapeHtml(t('Delete message'))}" title="${escapeHtml(t('Delete message'))}">×</button>`
          : `<button class="msg-tool" ${act('reportItem', 'message', m.id)} aria-label="${escapeHtml(t('Report message'))}" title="${escapeHtml(t('Report message'))}">⚑</button>`}</div>
      <div class="msg-body" dir="auto">${escapeHtml(m.body)}</div>
    </div>`;
}

function drawMessages() {
  const box = document.getElementById('chatMessages');
  if (!box) return;
  let day = '';
  const rows = CHAT.msgs.filter(m => !COMMUNITY.blocks.has(m.sender_id)).map(m => {
    const label = dayLabel(m.created_at);
    const head = label === day ? '' : `<div class="chat-day">${escapeHtml(label)}</div>`;
    day = label;
    return head + messageHtml(m);
  });
  box.innerHTML = (CHAT.more ? `<button class="btn-ghost text-sm chat-older" ${act('loadOlder')}>${t('Show older messages')}</button>` : '')
    + (rows.join('') || `<p class="muted p-6 text-center">${t('No messages yet. Start the conversation!')}</p>`);
}

const atBottom = () => { const b = document.getElementById('chatMessages'); return Boolean(b) && b.scrollHeight - b.scrollTop - b.clientHeight < 60; };

function seenBottom() {
  const btn = document.getElementById('chatNew');
  if (btn) btn.hidden = true;
  const cur = COMMUNITY.chat;
  const last = CHAT.msgs[CHAT.msgs.length - 1];
  if (cur && cur.kind === 'dm' && last && last.conversation_id === cur.id && !document.hidden) markRead(cur.id, last.created_at);
}

function chatToBottom() {
  const b = document.getElementById('chatMessages');
  if (b) b.scrollTop = b.scrollHeight;
  seenBottom();
}

const fetchMessages = cur => COMMUNITY.sb.from('messages').select('*').eq(chatCol(cur), cur.id);

async function loadMessages(cur) {
  leaveChannel();
  CHAT.msgs = [];
  const { data, error } = await fetchMessages(cur).order('id', { ascending: false }).limit(CHAT_PAGE);
  if (!sameChat(cur, COMMUNITY.chat)) return;
  const box = document.getElementById('chatMessages');
  if (!box) return;
  if (error) {
    box.innerHTML = `<p class="muted p-4">${escapeHtml(t('Could not load messages: {x}', { x: error.message }))}</p>`;
    return;
  }
  CHAT.msgs = (data || []).reverse();
  CHAT.more = CHAT.msgs.length === CHAT_PAGE;
  await namesFor(CHAT.msgs.map(m => m.sender_id));
  if (!sameChat(cur, COMMUNITY.chat)) return;
  drawMessages();
  chatToBottom();
  drawSide();
  if (document.body.dataset.page !== 'chat') return;

  leaveChannel();
  const col = chatCol(cur);
  COMMUNITY.channel = COMMUNITY.sb.channel(`${col}:${cur.id}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `${col}=eq.${cur.id}` }, payload => addMessages(cur, [payload.new]))
    .subscribe(status => { if (status === 'SUBSCRIBED') catchUp(cur); });
}

// Messages sent while the live link was starting or down.
async function catchUp(cur) {
  const last = CHAT.msgs[CHAT.msgs.length - 1];
  const { data } = await fetchMessages(cur).gt('id', last ? last.id : 0).order('id', { ascending: true }).limit(200);
  if (data && data.length) addMessages(cur, data);
}

async function addMessages(cur, list) {
  await namesFor(list.map(m => m.sender_id));
  if (!sameChat(cur, COMMUNITY.chat)) return;
  const known = new Set(CHAT.msgs.map(m => String(m.id)));
  const fresh = list.filter(m => !known.has(String(m.id)));
  if (!fresh.length) return;
  const follow = atBottom() || fresh.some(m => m.sender_id === COMMUNITY.user.id);
  const box = document.getElementById('chatMessages');
  const top = box ? box.scrollTop : 0;
  CHAT.msgs = [...CHAT.msgs, ...fresh].sort((a, b) => a.id - b.id);
  drawMessages();
  if (follow) return chatToBottom();
  if (box) box.scrollTop = top;
  const btn = document.getElementById('chatNew');
  if (btn && fresh.some(m => !COMMUNITY.blocks.has(m.sender_id))) btn.hidden = false;
}

async function loadOlder() {
  const cur = COMMUNITY.chat;
  const box = document.getElementById('chatMessages');
  const { data, error } = await fetchMessages(cur).lt('id', CHAT.msgs[0].id).order('id', { ascending: false }).limit(CHAT_PAGE);
  if (!sameChat(cur, COMMUNITY.chat)) return;
  if (error) return showToast(t('Could not load messages: {x}', { x: error.message }));
  await namesFor(data.map(m => m.sender_id));
  const fromEnd = box.scrollHeight - box.scrollTop;
  const known = new Set(CHAT.msgs.map(m => String(m.id)));
  CHAT.msgs = [...data.reverse().filter(m => !known.has(String(m.id))), ...CHAT.msgs];
  CHAT.more = data.length === CHAT_PAGE;
  drawMessages();
  box.scrollTop = box.scrollHeight - fromEnd; // stay on the message you were reading
}

async function sendMessage(event) {
  event.preventDefault();
  const input = document.getElementById('chatInput');
  const body = input.value.trim();
  const cur = COMMUNITY.chat;
  if (!body) return;
  input.value = '';
  CHAT.drafts.delete(chatKey(cur));
  const { data, error } = await COMMUNITY.sb.from('messages').insert({ [chatCol(cur)]: cur.id, body }).select().single();
  if (error) {
    // Give the text back, unless a new message is already being written.
    const now = document.getElementById('chatInput');
    if (now && now.dataset.chat === chatKey(cur) && !now.value) now.value = body;
    else CHAT.drafts.set(chatKey(cur), body);
    return showToast(t('Could not send: {x}', { x: error.message }));
  }
  if (cur.kind === 'dm') markRead(cur.id, data.created_at);
  await addMessages(cur, [data]);
}

async function deleteMessage(id) {
  if (!window.confirm(t('Delete this message for everyone?'))) return;
  const { error } = await COMMUNITY.sb.from('messages').delete().eq('id', id);
  if (error) return showToast(t('That did not work. Try again.'));
  const box = document.getElementById('chatMessages');
  const top = box ? box.scrollTop : 0;
  CHAT.msgs = CHAT.msgs.filter(m => String(m.id) !== String(id));
  drawMessages();
  if (box) box.scrollTop = top;
  showToast(t('Message deleted'));
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && document.body.dataset.page === 'chat' && signedIn() && COMMUNITY.chat && atBottom()) seenBottom();
});

Object.assign(ACTIONS, { messagePerson, openRoom, openConversation, setChatTab, backToChats, chatToBottom, loadOlder, deleteMessage });

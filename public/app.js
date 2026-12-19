(() => {
  'use strict';

  const CFG = window.SITE_CONFIG || {};
  const SITE_NAME = Object.assign({ bn: 'অচেনা আড্ডা', en: 'Stranger Adda' }, CFG.name);

  // ---- Lekha (Bangla + English) ----
  const STR = {
    bn: {
      headline: 'অচেনা কারও সাথে একটু আড্ডা।',
      sub: 'শুধু লেখা। সাইন-আপ লাগে না। আমরা তোমার মেসেজ জমা রাখি না।',
      start: 'চ্যাট শুরু করো',
      online: 'এখন অনলাইনে {n} জন',
      demoThem: 'কেমন আছো?',
      demoMe: 'ভালো। তুমি কোথা থেকে?',
      fine: 'এই সাইট শুধু ১৮ বছর বা তার বেশি বয়সীদের জন্য।',
      rulesTitle: 'শুরুর আগে তিনটা কথা',
      rule1: 'নাম্বার, ঠিকানা, ছবি বা টাকা অচেনা কাউকে দিও না।',
      rule2: 'গালি, হুমকি বা বিরক্ত করা চলবে না।',
      rule3: 'কারও কথা ভালো না লাগলে "পরের জন" চাপো।',
      ageLabel: 'আমার বয়স ১৮ বা তার বেশি, আর আমি এই নিয়মগুলো মানব।',
      cancel: 'বাতিল',
      agree: 'শুরু করো',
      connectedMsg: 'একজন অচেনা মানুষের সাথে যুক্ত হয়েছ। হাই বলো!',
      partnerLeft: 'অপর পাশের মানুষ চ্যাট ছেড়ে চলে গেছে।',
      youEnded: 'তুমি চ্যাট শেষ করেছ।',
      statusSearching: 'কাউকে খুঁজছি…',
      statusChatting: 'অচেনা কারও সাথে যুক্ত',
      statusEnded: 'চ্যাট শেষ',
      statusOffline: 'সংযোগ নেই',
      next: 'পরের জন',
      nextSure: 'নিশ্চিত?',
      end: 'শেষ',
      again: 'নতুন কারও সাথে কথা বলো',
      home: 'হোম',
      placeholder: 'কিছু লেখো…',
      send: 'পাঠাও',
      typing: 'লিখছে…',
      slow: 'একটু ধীরে লেখো।',
      tooLong: 'মেসেজ খুব বড়। ৫০০ অক্ষরের মধ্যে লেখো।',
      offlineMsg: 'সংযোগ বিচ্ছিন্ন হয়েছে।',
      retry: 'আবার চেষ্টা করো',
      langBtn: 'English',
    },
    en: {
      headline: 'Talk to a stranger for a while.',
      sub: 'Text only. No sign-up. We do not keep your messages.',
      start: 'Start chatting',
      online: '{n} online now',
      demoThem: 'How are you?',
      demoMe: 'Good. Where are you from?',
      fine: 'This site is only for people aged 18 or older.',
      rulesTitle: 'Three things before you start',
      rule1: 'Never give a stranger your number, address, photos or money.',
      rule2: 'No abuse, threats or harassment.',
      rule3: 'If you do not like the chat, tap "Next".',
      ageLabel: 'I am 18 or older and I agree to these rules.',
      cancel: 'Cancel',
      agree: 'Start',
      connectedMsg: 'You are connected to a stranger. Say hi!',
      partnerLeft: 'The other person has left the chat.',
      youEnded: 'You ended the chat.',
      statusSearching: 'Looking for someone…',
      statusChatting: 'Connected to a stranger',
      statusEnded: 'Chat ended',
      statusOffline: 'Not connected',
      next: 'Next',
      nextSure: 'Sure?',
      end: 'End',
      again: 'Talk to someone new',
      home: 'Home',
      placeholder: 'Type something…',
      send: 'Send',
      typing: 'Typing…',
      slow: 'Please type a little slower.',
      tooLong: 'Message too long. Keep it under 500 characters.',
      offlineMsg: 'Connection lost.',
      retry: 'Try again',
      langBtn: 'বাংলা',
    },
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    brand: $('brand'),
    langBtn: $('langBtn'),
    home: $('home'),
    startBtn: $('startBtn'),
    onlineNow: $('onlineNow'),
    chat: $('chat'),
    status: $('status'),
    nextBtn: $('nextBtn'),
    endBtn: $('endBtn'),
    log: $('log'),
    typing: $('typing'),
    after: $('after'),
    againBtn: $('againBtn'),
    homeBtn: $('homeBtn'),
    composer: $('composer'),
    input: $('input'),
    sendBtn: $('sendBtn'),
    rules: $('rules'),
    ageOk: $('ageOk'),
    rulesCancel: $('rulesCancel'),
    rulesAgree: $('rulesAgree'),
  };

  // ---- State ----
  let lang = 'bn';
  try {
    const saved = localStorage.getItem('lang');
    if (saved === 'bn' || saved === 'en') lang = saved;
  } catch (e) {}

  let ageConfirmed = false;
  try {
    ageConfirmed = sessionStorage.getItem('ageOk') === '1';
  } catch (e) {}

  let ws = null;
  let state = 'home'; // home | searching | chatting | left | offline
  let onlineCount = null;
  let pendingFind = false;
  let typingSent = false;
  let typingStopTimer = null;
  let partnerTypingTimer = null;
  let nextArmed = false;
  let nextArmTimer = null;
  let retryDelay = 1000;
  let reconnectTimer = null;

  function t(key, vars) {
    let s = (STR[lang] && STR[lang][key]) || STR.en[key] || key;
    if (vars) {
      for (const k of Object.keys(vars)) s = s.replace('{' + k + '}', vars[k]);
    }
    return s;
  }

  // ---- Screen ----
  function renderOnline() {
    if (onlineCount == null) {
      el.onlineNow.textContent = '';
      return;
    }
    const n = lang === 'bn' ? onlineCount.toLocaleString('bn-BD') : String(onlineCount);
    el.onlineNow.textContent = t('online', { n });
  }

  function renderState() {
    const inChat = state !== 'home';
    el.home.hidden = inChat;
    el.chat.hidden = !inChat;

    const statusKey = {
      searching: 'statusSearching',
      chatting: 'statusChatting',
      left: 'statusEnded',
      offline: 'statusOffline',
    }[state];
    el.status.textContent = statusKey ? t(statusKey) : '';

    const canType = state === 'chatting';
    el.input.disabled = !canType;
    el.sendBtn.disabled = !canType;

    el.nextBtn.hidden = state !== 'chatting';
    el.nextBtn.textContent = nextArmed ? t('nextSure') : t('next');
    el.endBtn.hidden = !(state === 'searching' || state === 'chatting');
    el.endBtn.textContent = t('end');

    el.after.hidden = !(state === 'left' || state === 'offline');
    el.againBtn.textContent = state === 'offline' ? t('retry') : t('again');
  }

  function applyLang() {
    document.documentElement.lang = lang;
    document.title = SITE_NAME[lang];
    el.brand.textContent = SITE_NAME[lang];
    document.querySelectorAll('[data-i18n]').forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    el.input.placeholder = t('placeholder');
    el.langBtn.textContent = t('langBtn');
    el.langBtn.setAttribute('lang', lang === 'bn' ? 'en' : 'bn');
    renderOnline();
    renderState();
  }

  function addLine(kind, text) {
    const li = document.createElement('li');
    li.className = 'msg ' + kind;
    li.textContent = text; // textContent: HTML kaj korbe na, tai safe
    el.log.appendChild(li);
    el.log.scrollTop = el.log.scrollHeight;
  }

  function disarmNext() {
    clearTimeout(nextArmTimer);
    nextArmed = false;
  }

  function setState(next) {
    state = next;
    disarmNext();
    if (next !== 'chatting') {
      stopTyping();
      showPartnerTyping(false);
    }
    renderState();
  }

  // ---- Typing ----
  function stopTyping() {
    clearTimeout(typingStopTimer);
    if (typingSent) {
      typingSent = false;
      sendJSON({ type: 'typing', on: false });
    }
  }

  function showPartnerTyping(on) {
    clearTimeout(partnerTypingTimer);
    el.typing.textContent = on ? t('typing') : '';
    if (on) partnerTypingTimer = setTimeout(() => (el.typing.textContent = ''), 4000);
  }

  // ---- Connection ----
  function sendJSON(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  function connect() {
    if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const sock = new WebSocket(proto + '//' + location.host);
    ws = sock;

    sock.addEventListener('open', () => {
      retryDelay = 1000;
      if (pendingFind) {
        pendingFind = false;
        sendJSON({ type: 'find' });
      }
    });

    sock.addEventListener('message', (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch (e) {
        return;
      }
      onServer(m);
    });

    sock.addEventListener('close', () => {
      if (ws !== sock) return;
      onClosed();
    });
  }

  function onClosed() {
    onlineCount = null;
    renderOnline();
    if (state === 'searching' || state === 'chatting') {
      addLine('sys', t('offlineMsg'));
      setState('offline');
    }
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 10000);
  }

  function onServer(m) {
    switch (m.type) {
      case 'online':
        onlineCount = Number(m.count) || 0;
        renderOnline();
        break;

      case 'matched':
        if (state === 'searching') {
          setState('chatting');
          addLine('sys', t('connectedMsg'));
          el.input.focus();
        }
        break;

      case 'msg':
        if (state === 'chatting' && typeof m.text === 'string') {
          addLine('them', m.text);
          showPartnerTyping(false);
        }
        break;

      case 'typing':
        if (state === 'chatting') showPartnerTyping(m.on === true);
        break;

      case 'partner_left':
        if (state === 'chatting') {
          addLine('sys', t('partnerLeft'));
          setState('left');
        }
        break;

      case 'error':
        if (m.code === 'rate_limit') addLine('sys', t('slow'));
        else if (m.code === 'too_long') addLine('sys', t('tooLong'));
        break;
    }
  }

  // ---- Actions ----
  function beginSearch() {
    el.log.textContent = '';
    setState('searching');
    if (!sendJSON({ type: 'find' })) {
      pendingFind = true;
      connect();
    }
  }

  function openRules() {
    el.ageOk.checked = false;
    el.rulesAgree.disabled = true;
    el.rules.showModal();
  }

  el.startBtn.addEventListener('click', () => {
    if (ageConfirmed) beginSearch();
    else openRules();
  });

  el.ageOk.addEventListener('change', () => {
    el.rulesAgree.disabled = !el.ageOk.checked;
  });

  el.rulesCancel.addEventListener('click', () => el.rules.close());

  el.rulesAgree.addEventListener('click', () => {
    if (!el.ageOk.checked) return;
    ageConfirmed = true;
    try {
      sessionStorage.setItem('ageOk', '1');
    } catch (e) {}
    el.rules.close();
    beginSearch();
  });

  // "Next" duibar chapte hoy, jate vul kore ekbar chaple chat na ke jay.
  el.nextBtn.addEventListener('click', () => {
    if (state !== 'chatting') return;
    if (!nextArmed) {
      nextArmed = true;
      renderState();
      nextArmTimer = setTimeout(() => {
        nextArmed = false;
        renderState();
      }, 2500);
      return;
    }
    disarmNext();
    el.log.textContent = '';
    sendJSON({ type: 'next' });
    setState('searching');
  });

  el.endBtn.addEventListener('click', () => {
    sendJSON({ type: 'end' });
    addLine('sys', t('youEnded'));
    setState('left');
  });

  el.againBtn.addEventListener('click', beginSearch);

  el.homeBtn.addEventListener('click', () => {
    sendJSON({ type: 'end' });
    el.log.textContent = '';
    setState('home');
  });

  el.composer.addEventListener('submit', (e) => {
    e.preventDefault();
    if (state !== 'chatting') return;
    const text = el.input.value.trim();
    if (!text) return;
    if (sendJSON({ type: 'msg', text })) {
      addLine('me', text);
      el.input.value = '';
      stopTyping();
    }
  });

  el.input.addEventListener('input', () => {
    if (state !== 'chatting') return;
    if (!typingSent) {
      typingSent = true;
      sendJSON({ type: 'typing', on: true });
    }
    clearTimeout(typingStopTimer);
    typingStopTimer = setTimeout(stopTyping, 2000);
  });

  el.langBtn.addEventListener('click', () => {
    lang = lang === 'bn' ? 'en' : 'bn';
    try {
      localStorage.setItem('lang', lang);
    } catch (e) {}
    applyLang();
  });

  // ---- Shuru ----
  applyLang();
  connect();
})();

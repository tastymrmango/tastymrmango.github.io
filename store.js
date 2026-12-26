/* Shared storage through server.js. Returns null when the page is opened
   without a server, and the app then saves in this browser only. */
window.appStore = async function () {
  if (!location.protocol.startsWith('http')) return null;
  /* static hosting such as GitHub Pages has no server: save in this browser */
  if ((await fetch('/api/state').catch(() => null))?.status === 404) return null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let pin = localStorage.getItem('abcd-pin') || '';
  let writes = 0, last = '', asking = false;
  const listeners = [];
  async function api(path, method = 'GET', body) {
    const res = await fetch(path, { method, headers: { 'x-pin': pin, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (res.status === 401 && !asking) {
      asking = true;
      pin = prompt('Enter the PIN shown on the server computer') || '';
      localStorage.setItem('abcd-pin', pin);
      asking = false;
    }
    if (!res.ok) throw new Error(res.status);
    return res.json();
  }
  async function poll() {
    for (;;) {
      try {
        const before = writes, state = await api('/api/state'), text = JSON.stringify(state);
        /* skip an answer that may be older than our own latest change */
        if (before === writes && text !== last) { last = text; listeners.forEach(f => f(state)); }
      } catch (e) { /* try again */ }
      await sleep(2000);
    }
  }
  /* keep trying until the server has the change */
  async function write(path, method, body) {
    writes++;
    for (;;) {
      try { await api(path, method, body); break; }
      catch (e) { document.querySelector('#status').textContent = 'Not saved yet. Trying to reach the server…'; await sleep(3000); }
    }
    writes++; last = '';
  }
  const snap = (id, v) => ({ id, exists: !!v, data: () => structuredClone(v) });
  setTimeout(poll);
  return {
    doc: path => ({
      set: v => write('/api/doc/' + path, 'PUT', v),
      delete: () => write('/api/doc/' + path, 'DELETE'),
      onSnapshot: f => listeners.push(s => f(snap('main', s.config)))
    }),
    collection: () => ({ onSnapshot: f => listeners.push(s => f({ docs: Object.entries(s.orders).map(([id, v]) => snap(id, v)) })) }),
    billNo: async id => (await api('/api/billno', 'POST', { id })).n
  };
};

// PeerJS options shared by host and players. ?ps=host:port points at an own PeerJS server (tests: npx peerjs --port 9000).
export const ROOM_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';   // no I, no O (and no digits at all)
export const hostId = code => `bbx-xmas-${code}`;
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').split('').filter(c => ROOM_LETTERS.includes(c)).join('').slice(0, 4);

export function psParam() {
  return new URLSearchParams(location.search).get('ps') || '';
}

export function peerOptions() {
  const o = { debug: 1 };
  const ps = psParam();
  if (ps) {
    const [host, port] = ps.split(':');
    const p = Number(port) || 9000;
    Object.assign(o, { host, port: p, path: '/', secure: p === 443 });
  }
  return o;
}

export const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);

export const randomId = (n = 12) => {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};

export const BRAND = ['#0067AD', '#388583', '#63AF47', '#F8AC00', '#A276AE', '#C8462F'];
export const LOGO_SVG = '<svg viewBox="0 0 1359.7 1359.1" aria-label="berufsbildner.ch"><rect x="906.5" y="0" width="453.2" height="453.2" fill="#63AF47"/><rect x="453.3" y="453.2" width="453.2" height="453.2" fill="#388583"/><rect x="0" y="905.9" width="453.2" height="453.2" fill="#0067AD"/></svg>';

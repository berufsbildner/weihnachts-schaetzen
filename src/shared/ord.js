// "Nº" as on the envelopes: put text into an element, turning every º into a small raised, underlined o.
export function setOrd(el, s) {
  el.textContent = '';
  String(s).split('º').forEach((t, i) => {
    if (i) { const o = document.createElement('i'); o.className = 'ord'; o.textContent = 'o'; el.append(o); }
    if (t) el.append(t);
  });
  return el;
}
export const ORD_CSS = '.ord{font-style:normal;display:inline-block;font-size:.56em;line-height:1;vertical-align:.62em;border-bottom:.1em solid currentColor;padding:0 .04em;margin:0 .06em 0 .02em}';

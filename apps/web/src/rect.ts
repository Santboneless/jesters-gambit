// Where an element is on the screen, in every browser (D-105). Cards get their size with the CSS `zoom`, and WebKit (Safari)
// answers getBoundingClientRect for whatever lies in a zoom in the element's own units: divided by the zoom, far from where
// it really is. Chrome, Edge and Firefox give the place on the screen. Use this for cards and everything inside them.

let ownUnits: boolean | null = null;
/** Tried out once, instead of asking which browser this is: Safari may change. */
function zoomIsLeftOut(): boolean {
  if (ownUnits === null) {
    const probe = document.createElement('div');
    probe.style.cssText = 'position: absolute; visibility: hidden; width: 10px; height: 10px; zoom: 2';
    document.body.append(probe);
    ownUnits = probe.getBoundingClientRect().width < 15;
    probe.remove();
  }
  return ownUnits;
}

export function rectOf(el: Element): DOMRect {
  const r = el.getBoundingClientRect();
  if (!zoomIsLeftOut()) return r;
  let zoom = 1;
  for (let e: Element | null = el; e; e = e.parentElement) zoom *= Number(getComputedStyle(e).zoom) || 1;
  return new DOMRect(r.x * zoom, r.y * zoom, r.width * zoom, r.height * zoom);
}

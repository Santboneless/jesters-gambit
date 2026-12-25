import { firefox, test } from '@playwright/test';
test('zz-diag', async ({}, info) => {
  for (const prefs of [{}, { 'ui.primaryPointerCapabilities': 6, 'ui.allPointerCapabilities': 6 }, { 'media.cubeb.backend': 'null' }, { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 }] as Record<string, number | string>[]) {
    const b = await firefox.launch({ firefoxUserPrefs: { 'media.volume_scale': '0.0', ...prefs } });
    const p = await b.newPage();
    await p.setContent('<button>x</button>');
    await p.evaluate(() => { document.querySelector('button')!.onclick = () => { const c = new AudioContext(); (window as any).c = c; void c.resume(); }; });
    await p.click('button');
    await p.waitForTimeout(3000);
    console.log('DIAG', JSON.stringify(prefs), await p.evaluate(() => JSON.stringify({ fine: matchMedia('(pointer: fine)').matches, anyfine: matchMedia('(any-pointer: fine)').matches, none: matchMedia('(pointer: none)').matches, hover: matchMedia('(hover: hover)').matches, state: (window as any).c.state, t: (window as any).c.currentTime })));
    await b.close();
  }
});

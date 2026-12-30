// Many pictures on one sheet, each with its name: node tools/look/sheet.mts <out.jpg> <columns> <width of one> <folder> <regular expression…>
import { readdirSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const [out, cols, width, folder, ...wanted] = process.argv.slice(2) as [string, string, string, string, ...string[]];
const all = readdirSync(folder).sort();
const files = wanted.flatMap((w) => all.filter((f) => new RegExp(w).test(f)));
const html = `${out}.html`;
writeFileSync(html, `<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(${cols},${width}px);gap:4px;font:12px sans-serif;width:max-content">${files
  .map((f) => `<div style="background:#fff">${f.replace(/\.\w+$/, '')}<img src="${pathToFileURL(resolve(folder, f))}" style="width:${width}px;display:block"></div>`).join('')}`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(cols) * (Number(width) + 4), height: 400 } });
await page.goto(pathToFileURL(resolve(html)).href);
await page.screenshot({ path: out, type: 'jpeg', quality: 85, fullPage: true });
await browser.close();
rmSync(html);
console.log(out, files.length);

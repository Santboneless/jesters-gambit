import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SaveFile } from '../src/save.ts';
import { addresses } from '../src/addresses.ts';

const fresh = () => join(mkdtempSync(join(tmpdir(), 'jg-')), 'deeper', 'save.json');

test('what is set is there next time, what is removed is not', () => {
  const path = fresh();
  const a = new SaveFile(path);
  a.set('name', 'Anna');
  a.set('sound', 'off');
  a.set('sound', null);
  a.flush();
  assert.deepEqual(new SaveFile(path).entries, { name: 'Anna' });
});

test('a damaged file is set aside and the copy of last time is used', () => {
  const path = fresh();
  const a = new SaveFile(path);
  a.set('stars', '7');
  a.flush();
  new SaveFile(path); // a good start makes the copy
  writeFileSync(path, '{"version":1,"entr');
  const said: string[] = [];
  const b = new SaveFile(path, (m) => said.push(m));
  assert.deepEqual(b.entries, { stars: '7' });
  assert.equal(said.length, 1);
  const aside = readdirSync(join(path, '..')).find((f) => f.includes('.broken-'));
  assert.ok(aside);
  assert.equal(readFileSync(join(path, '..', aside), 'utf8'), '{"version":1,"entr');
  b.set('stars', '8');
  b.flush();
  assert.deepEqual(new SaveFile(path).entries, { stars: '8' });
});

test('a save of a newer version is not overwritten without a trace', () => {
  const path = fresh();
  const a = new SaveFile(path);
  a.set('x', '1');
  a.flush();
  writeFileSync(path, JSON.stringify({ version: 99, savedAt: '', entries: { x: 'future' } }));
  new SaveFile(path);
  assert.ok(readdirSync(join(path, '..')).some((f) => f.includes('.broken-')));
});

test('links for friends: the home network first, virtual adapters last', () => {
  const on = (address: string, internal = false) => [{ address, family: 'IPv4' as const, internal, netmask: '', mac: '', cidr: null }];
  assert.deepEqual(addresses({
    'vEthernet (WSL)': on('172.28.0.1'),
    'VirtualBox Host-Only Network': on('192.168.56.1'),
    'Loopback Pseudo-Interface 1': on('127.0.0.1', true),
    Ethernet: on('169.254.3.4'),
    'Wi-Fi': on('192.168.1.23'),
    'Ethernet 2': on('10.0.0.5'),
  }), ['192.168.1.23', '10.0.0.5', '192.168.56.1', '172.28.0.1']);
});

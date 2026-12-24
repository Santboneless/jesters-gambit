// What a player pastes under "Invite link" (readLink in apps/web/src/connection.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLink } from '../../apps/web/src/connection.ts';

const read = (text) => { const r = readLink(text); return r && [r.server.origin, r.code]; };

test('invite links and addresses are understood, with or without http', () => {
  assert.deepEqual(read('http://192.168.1.20:3001/?room=ab2d'), ['http://192.168.1.20:3001', 'AB2D']);
  assert.deepEqual(read('  https://jester.example.com/?room=WXYZ \n'), ['https://jester.example.com', 'WXYZ']);
  assert.deepEqual(read('192.168.1.20:3001'), ['http://192.168.1.20:3001', '']);
  assert.deepEqual(read('localhost:3001/?room=WXYZ'), ['http://localhost:3001', 'WXYZ']);
  assert.deepEqual(read('jester.example.com'), ['https://jester.example.com', '']);
});

test('anything else is not', () => {
  for (const text of ['', 'WXYZ', 'come and play', 'ftp://example.com/x', 'javascript:alert(1)', 'http://']) assert.equal(read(text), null, text);
});

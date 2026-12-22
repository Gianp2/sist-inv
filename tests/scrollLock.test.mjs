import test from 'node:test';
import assert from 'node:assert/strict';
import { lockPageScroll } from '../src/utils/scrollLock.js';

test('restores the original page scroll after all overlays close', () => {
  const bodyStyle = { position:'', top:'', left:'', right:'', width:'', overflow:'auto', paddingRight:'' };
  const rootStyle = { overflow:'' };
  const calls = [];
  globalThis.document = { body:{style:bodyStyle}, documentElement:{style:rootStyle,clientWidth:375} };
  globalThis.window = { scrollY:280,scrollX:0,innerWidth:375,scrollTo:(x,y)=>calls.push([x,y]) };
  const closeDrawer = lockPageScroll();
  assert.equal(bodyStyle.position,'fixed');
  assert.equal(bodyStyle.top,'-280px');
  assert.equal(rootStyle.overflow,'hidden');
  const closeModal = lockPageScroll();
  closeDrawer();
  assert.equal(bodyStyle.position,'fixed');
  assert.deepEqual(calls,[]);
  closeModal();
  assert.equal(bodyStyle.position,'');
  assert.equal(bodyStyle.overflow,'auto');
  assert.equal(rootStyle.overflow,'');
  assert.deepEqual(calls,[[0,280]]);
  closeModal();
  assert.equal(calls.length,1);
  delete globalThis.window;
  delete globalThis.document;
});

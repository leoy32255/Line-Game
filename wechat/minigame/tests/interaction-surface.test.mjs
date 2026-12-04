import test from 'node:test';
import assert from 'node:assert/strict';
import { uiHarness } from './ui-harness.mjs';
import { until, sut } from './helpers.mjs';
import { createWxInput } from '../src/input.js';

const center = b => ({ clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 });
const btn = (h, id) => {
  const b = h.app.getButtons().find(v => v.id === id && !v.disabled);
  assert.ok(b, id); return center(b);
};
function finger(h, from, to = from, moves = []) {
  h.p.callbacks.start({ touches: [from] });
  for (const point of moves) h.p.callbacks.move({ touches: [point] });
  h.p.callbacks.end({ touches: [], changedTouches: [to] });
}
async function setup(h, count = 4) {
  await until(() => h.app.session.snapshot && !h.app.session.busy);
  await h.tap('cabin-board'); await h.slide('player-count', count, 2, 15);
  await h.scrollTo('order-BLACK'); await h.render();
}
const order = h => sut.readPreferences(h.p.storage).turnOrder;

test('tap selection shows the side; a second tap reorders; a release-only drag overrides the last move', async () => {
  const h = uiHarness();
  try {
    await setup(h);
    const current = h.app.session.stateHash;
    finger(h, btn(h, 'order-GREEN')); await h.render();
    assert.ok(h.texts.some(t => t.includes('已选绿方')));
    finger(h, btn(h, 'order-BLACK')); await h.render();
    assert.deepEqual(order(h), ['GREEN', 'BLACK', 'WHITE', 'PURPLE']);
    finger(h, btn(h, 'order-PURPLE'), btn(h, 'order-BLACK'), [btn(h, 'order-WHITE')]); await h.render();
    assert.deepEqual(order(h), ['GREEN', 'PURPLE', 'BLACK', 'WHITE']);
    finger(h, btn(h, 'order-WHITE'), btn(h, 'order-PURPLE')); await h.render();
    const wanted = ['GREEN', 'WHITE', 'PURPLE', 'BLACK'];
    assert.deepEqual(order(h), wanted); assert.equal(h.app.session.stateHash, current);
    // Cancelling a drop outside the strip must not commit the last hovered slot.
    finger(h, btn(h, 'order-BLACK'), { clientX: 1, clientY: 1 }, [btn(h, 'order-GREEN')]); await h.render();
    assert.deepEqual(order(h), wanted);
    await h.scrollTo('new-game'); await h.tap('new-game');
    await until(() => !h.app.session.busy && h.app.session.snapshot?.currentPlayer === 'GREEN');
    assert.deepEqual(h.app.session.settings.turnOrder, wanted);
    assert.equal(await h.app.session.act({ type: 'skip' }), true);
    assert.equal(h.app.session.snapshot.currentPlayer, 'WHITE');
  } finally { h.app.dispose(); }
});

test('cross-row drag from a colour chip owns its gesture without a hold (15 participants)', async () => {
  const h = uiHarness();
  try {
    await setup(h, 15);
    await h.scrollTo('order-TEAL'); await h.render();
    const buttons = h.app.getButtons().filter(b => b.id.startsWith('order-'));
    const pair = buttons.flatMap(a => buttons.filter(b => b.x === a.x && b.y > a.y).map(b => [a,b]))[0];
    assert.ok(pair, 'two visible chips in adjacent rows');
    const [src,dst] = pair, before = [...order(h)], from = src.id.slice(6), to = dst.id.slice(6);
    const expected = before.filter(p => p !== from); expected.splice(before.indexOf(to), 0, from);
    finger(h, center(src), center(dst), [center(dst)]); await h.render(); assert.deepEqual(order(h), expected);
  } finally { h.app.dispose(); }
});

test('partially visible cabin buttons accept touches only on their painted portion', async () => {
  let wheel;
  const h = uiHarness({ platformOverrides: { wheel: fn => { wheel = fn; } } });
  try {
    await setup(h, 2); await h.scrollTo('terminology');
    const before = sut.readPreferences(h.p.storage).terminology;
    const orig = h.app.getButtons().find(b => b.id === 'terminology');
    const first = h.app.getButtons().find(b => b.id === 'language');
    // These are the first sheet buttons (no version header in this fixture).
    assert.equal(first.y, orig.y);
    wheel({ clientX: 150, clientY: orig.y + 100, deltaY: 20 }); await h.render();
    const part = h.app.getButtons({ includeClipped: true }).find(b => b.id === 'terminology');
    assert.ok(part?.clipped && part.height > 0 && part.height < orig.height);
    finger(h, { clientX: center(part).clientX, clientY: part.y - 1 }); await h.render();
    assert.equal(sut.readPreferences(h.p.storage).terminology, before);
    finger(h, center(part)); await h.render();
    assert.equal(sut.readPreferences(h.p.storage).terminology, 'war');
  } finally { h.app.dispose(); }
});

test('native touch x/y is normalized for all callbacks and retains the last known release point', () => {
  const handlers = {}, api = {};
  for (const k of ['Start','Move','End']) api['onTouch' + k] = fn => { handlers[k] = fn; };
  const input = createWxInput(api), seen = [];
  input.touchStart(e => seen.push(e.touches[0])); input.touchMove(e => seen.push(e.touches[0]));
  input.touchEnd(e => seen.push(e.changedTouches[0]));
  handlers.Start({ touches: [{ identifier: 1, x: 5, y: 7 }] });
  handlers.Move({ touches: [{ identifier: 1, x: 9, y: 11 }] });
  handlers.End({ touches: [] });
  assert.deepEqual(seen.map(p => [p?.clientX, p?.clientY]), [[5,7],[9,11],[9,11]]);
  assert.equal(seen[0].identifier, 1);
});

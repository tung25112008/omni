// ==UserScript==
// @name         Ember • Tự nhảy
// @version      1.0.1
// @match        https://me.solare.cc/*
// @run-at       document-idle
// @grant        none
// @inject-into  page
// @sandbox      raw
// ==/UserScript==

(() => {
  'use strict';
  if (location.hostname !== 'me.solare.cc' || document.getElementById('ember-auto')) return;

  const button = document.createElement('button');
  button.id = 'ember-auto';
  button.type = 'button';
  button.style.cssText = `all:initial;box-sizing:border-box;position:fixed;z-index:2147483647;
    left:50%;top:max(10px,env(safe-area-inset-top));transform:translateX(-50%);
    font:700 14px/1.2 system-ui,sans-serif;cursor:pointer;touch-action:manipulation;
    padding:11px 12px;border:2px solid #16183d;border-radius:22px;color:#16183d;
    box-shadow:0 3px #16183d;white-space:nowrap;display:none`;
  document.body.append(button);

  let root, active = false, detach, lastPlay, saveStart, started, lastFrame;
  const inside = selector => root.querySelector(selector);
  function label(text, color) {
    if (button.textContent !== text) {
      button.textContent = text;
      button.style.background = color;
    }
    button.setAttribute('aria-pressed', String(active));
  }
  function stop(reason = 'Bật tự chơi') {
    active = false;
    detach?.();
    detach = lastPlay = saveStart = null;
    label(reason, '#ffce58');
  }
  function jump() {
    window.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space', key: ' ', bubbles: true, cancelable: true}));
  }

  // Observe only Ember's 2D context. Its target is an annulus, then the flame's
  // glow and rotation give the origin and tangent of the next jump.
  function track(canvas, worlds) {
    const ctx = canvas.getContext('2d');
    const {arc, createRadialGradient, rotate} = ctx;
    let ax, ay, ar, tx, ty, radius, x, y, scale, glow = false;
    let lastX, lastTime, speed = 0, planet = -1, fired = false, previousAngle;
    function circle(cx, cy, r, start, end, reverse) {
      if (reverse && ax === cx && ay === cy && r > ar * .60 && r < ar * .81 && end - start >= 6.28) {
        tx = cx; ty = cy; radius = ar;
      }
      ax = cx; ay = cy; ar = r;
      return arc.apply(this, arguments);
    }
    function gradient(cx, cy, inner, ex, ey, outer) {
      if (radius && inner === 0 && cx === ex && cy === ey) {
        x = cx; y = cy; scale = outer / 44; glow = true;
      }
      return createRadialGradient.apply(this, arguments);
    }
    function turn(angle) {
      if (glow) {
        glow = false;
        aim(angle);
        radius = 0;
      }
      return rotate.call(this, angle);
    }
    function aim(angle) {
      if (!active || document.hidden || !playing() || !scale) return;
      const now = performance.now(), count = Number(worlds.textContent);
      lastFrame = now;
      const dt = (now - lastTime) / 1000;
      const center = (tx - innerWidth / 2) / scale;
      if (planet !== count) {
        planet = count;
        speed = 0; fired = false; previousAngle = undefined;
      } else if (dt > 0) {
        // Ember caps each simulation step even when browser frames are slow.
        const step = Math.min(dt, .05);
        speed += (step / .16) * ((center - lastX) / step - speed);
      }
      lastTime = now; lastX = center;
      const spin = Math.sin(angle - previousAngle);
      previousAngle = angle;
      if (fired || !spin || Math.abs(spin) > .3) return;
      const vx = Math.cos(angle), vy = Math.sin(angle), dy = ty - y;
      const flight = (Math.hypot(tx - x, dy) - radius) / scale / (360 + 1.5 * Math.min(count, 60));
      const dx = tx - x + Math.max(-65, Math.min(65, speed)) * scale * flight;
      if (vx * dx + vy * dy <= 0) return;
      // Aim across the line between planets to pick up sparks, keeping the
      // predicted landing inside the outer ring even with some drift.
      const miss = (vx * dy - vy * dx) * Math.sign(spin) / radius;
      if (miss > -.32 || miss < -.88) return;
      fired = true;
      queueMicrotask(() => {
        if (active && !document.hidden && canvas.isConnected && playing()) jump();
      });
      // The game ignores input briefly after landing. Allow a new pass if
      // Ember is still orbiting this planet rather than in flight.
      setTimeout(() => { if (planet === count) fired = false; }, 350);
    }
    ctx.arc = circle;
    ctx.createRadialGradient = gradient;
    ctx.rotate = turn;
    return () => {
      if (ctx.arc === circle) delete ctx.arc;
      if (ctx.createRadialGradient === gradient) delete ctx.createRadialGradient;
      if (ctx.rotate === turn) delete ctx.rotate;
    };
  }

  function playing() {
    return inside('.em-hud:not([hidden])') && !inside('#emPause:not([hidden])');
  }
  // Ember replaces the old quest rows after saving. Watch only the results
  // list, not the HUD (which changes on every score update).
  let pendingList, firstQuest;
  function saveConfirmed(result) {
    const first = result.querySelector('.em-q');
    if (result !== pendingList) {
      pendingList = result;
      firstQuest = first;
    }
    if (first && first !== firstQuest) return true;
    // Auto may have been enabled after the rows were already replaced.
    const note = inside('#emSave');
    if (note?.classList.contains('ok') || result.querySelector('.em-q.just')) return true;
    const numbers = note?.textContent.match(/\d+/g);
    return numbers?.length === 2 && Number(numbers[1]) === result.querySelectorAll('.em-q').length;
  }
  function tick() {
    const game = document.querySelector('.ember:not(.out)');
    if (game !== root) {
      stop();
      root = game;
      pendingList = firstQuest = null;
      button.style.display = root ? 'block' : 'none';
    }
    if (!active || document.hidden || !root) return;
    const now = performance.now();
    if (inside('.em-unlock,.em-coupon.redeemed')) return stop('Đã hoàn thành');
    if (inside('#emPause:not([hidden])')) {
      lastFrame = now;
      jump();
      return;
    }
    if (playing()) {
      lastPlay = saveStart = pendingList = firstQuest = null;
      if (!detach) {
        detach = track(inside('canvas.em-cv'), inside('#emWorlds'));
        lastFrame = now;
      }
      if (now - lastFrame > 8000) stop('Mất tín hiệu');
      return;
    }
    detach?.();
    detach = null;
    const play = inside('[data-em="play"]');
    if (!play) return;
    if (inside('.em-note.bad')) return stop('Lỗi lưu • Dừng');
    const quests = inside('.em-qs');
    if (!quests?.querySelector('.em-q')) return stop('Chưa có nhiệm vụ');
    if (!quests.querySelector('.em-q:not(.done):not(.just)')) return stop('Đã hoàn thành');
    if (quests.id === 'emQs' && !saveConfirmed(quests)) {
      saveStart ??= now;
      if (now - saveStart > 15000) label('Chờ lưu • Dừng', '#7ce4c9');
      return;
    }
    if (saveStart) {
      saveStart = null;
      label('Dừng tự chơi', '#7ce4c9');
    }
    if (lastPlay === play || play.classList.contains('busy')) {
      if (now - started > 20000) stop('Chưa vào được');
      return;
    }
    lastPlay = play;
    started = now;
    play.click();
  }
  button.onclick = () => {
    if (active) return stop();
    active = true;
    started = performance.now();
    label('Dừng tự chơi', '#7ce4c9');
    tick();
  };
  tick();
  setInterval(tick, 300);
})();

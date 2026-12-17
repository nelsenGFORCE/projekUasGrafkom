// Jalankan dengan Node 22+, three@0.180.0, playwright dan Chromium.
// Uji loop utama tanpa server, koneksi CDN atau perubahan pada file Orang A.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const three = new URL('../', import.meta.resolve('three'));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
    const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.route('http://localhost:5173/**', (r) => {
        const path = new URL(r.request().url()).pathname.slice(1);
        return r.fulfill({ path: fileURLToPath(new URL(path || 'index.html', root)) });
    });
    const cdn = 'https://cdn.jsdelivr.net/npm/three@0.180.0/';
    await page.route(cdn + '**', (r) =>
        r.fulfill({
            path: fileURLToPath(new URL(r.request().url().slice(cdn.length), three)),
            headers: { 'Access-Control-Allow-Origin': '*' },
        }),
    );
    await page.addInitScript(() => {
        window.requestAnimationFrame = (fn) => {
            window.nextFrame = fn;
        };
    });
    await page.goto('http://localhost:5173/');
    await page.waitForFunction(() => !!window.nextFrame, undefined, { polling: 100, timeout: 10000 });
    const result = await page.evaluate(async () => {
        const w = await import('./world.js'),
            c = await import('./camera.js');
        const { renderer, camera, scene } = await import('./core.js');
        const press = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));
        const check = (ok, message) => {
            if (!ok) throw new Error(message);
        };
        const hud = document.querySelector('div');
        for (const actor of [w.hela, w.thorChained, w.thorField, w.odin, w.loki, w.thorAsgard]) {
            check(actor.userData.h && actor.userData.model, actor.name);
            actor.traverse((o) => {
                if (o.isMesh) check(o.castShadow && o.receiveShadow, 'Bayangan ' + actor.name);
            });
        }
        check(
            w.colliders.some((b) => b.max.z === w.ASGARD.z - 60),
            'Dinding istana',
        );
        press('h');
        check(hud.style.display === 'none', 'HUD');
        const render = renderer.render.bind(renderer);
        let frames = 0,
            peak = 0,
            ground = false,
            wall = false;
        const times = new Set([
            0, 1, 2.3, 3, 7, 10, 17.4, 17.7, 20, 23, 25, 31, 38, 54, 62, 69, 78, 81, 83, 84, 86, 87, 91, 92, 94, 98,
            101, 103, 104.8, 106, 109.6, 110.3, 111, 113, 115, 119, 121.2, 123.5, 124, 126, 128,
        ]);
        // Semua frame melewati updateWorld dan direct. Ambil sampel render GPU pada tiap shot.
        let gpu = false;
        renderer.render = (...args) => {
            if (!gpu) return;
            render(...args);
            frames++;
            peak = Math.max(peak, renderer.info.render.triangles);
        };
        const fps = 30;
        for (let i = 0; i <= w.END * fps + 1; i++) {
            const t = i / fps;
            gpu = times.has(t);
            window.nextFrame((i * 1000) / fps);
            check(Number.isFinite(camera.position.x + c.curTarget.y + camera.fov), 'Kamera ' + t);
            if (c.isBlocked()) {
                if (t >= 110 && t < 113.3) ground = true;
                if (t >= 118.1 && t < 123.7) wall = true;
            }
            if (t === 84)
                w.odin.traverse((o) => {
                    if (o.isMesh) check(Math.abs(o.material.opacity - 0.5) < 0.001, 'Fade Odin');
                });
            if (t === 87) check(!w.odin.visible && w.head(w.thorField).y < 1.45, 'Berlutut');
        }
        check(hud.innerText.includes('2:08.0') && w.thorAsgard.visible, 'Akhir');
        check(ground && wall, 'Collision');
        check(peak < 300000, 'Batas segitiga');
        gpu = true;
        press(' ');
        press('ArrowLeft');
        window.nextFrame(129000);
        check(hud.textContent.includes('2:03.0') && !w.thorAsgard.visible, 'Pause dan seek');
        press('ArrowRight');
        window.nextFrame(130000);
        for (const key of ['1', '2', '3']) {
            const before = renderer.domElement.toDataURL();
            press(key);
            window.nextFrame(131000);
            check(renderer.domElement.toDataURL() !== before, 'Tombol ' + key);
            press(key);
            window.nextFrame(132000);
        }
        press('r');
        window.nextFrame(133000);
        check(w.hela.visible && !w.thorAsgard.visible && w.hela.position.y > 9, 'Restart');
        w.updateWorld(50, c.curTarget);
        w.odin.traverse((o) => {
            if (o.isMesh) check(o.material.opacity === 1 && o.castShadow, 'Seek Odin');
        });
        check(renderer.getContext().getError() === 0, 'WebGL');
        return { frames, peak, ground, wall };
    });
    assert.deepEqual(errors, []);
    console.log(result);
} finally {
    await browser.close();
}

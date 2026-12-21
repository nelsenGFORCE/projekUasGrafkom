import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { renderer, scene, camera } from './core.js';
import { updateWorld, lighting, toggleSpecular, colliderHelpers, END } from './world.js';
import { direct, curTarget, camHelper, shotName, isBlocked, resetShot } from './camera.js';

// =====================================================================
// MAIN: HUD, keyboard, animation loop
// =====================================================================

const controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false;

// =====================================================================
// HUD + KEYBOARD
// =====================================================================
const hudCss = document.createElement('style');
hudCss.textContent = `
#hud { position: fixed; top: 16px; left: 16px; width: 280px; padding: 14px 16px;
    border-radius: 10px; background: rgba(12, 14, 20, 0.8); backdrop-filter: blur(6px);
    color: #e8eaf0; font: 12px/1.5 system-ui, 'Segoe UI', sans-serif; pointer-events: none;
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35); user-select: none; }
#hud .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
#hud .time { font: 600 20px/1 Consolas, ui-monospace, monospace; font-variant-numeric: tabular-nums; }
#hud .time small { font-size: 12px; font-weight: 400; color: #9aa1b1; }
#hud .bar { height: 4px; margin: 10px 0 12px; border-radius: 2px; background: rgba(255, 255, 255, 0.15); overflow: hidden; }
#hud .bar i { display: block; height: 100%; background: #f2c14e; }
#hud .label { margin-top: 2px; color: #9aa1b1; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; }
#hud .shot { margin-bottom: 10px; font-weight: 600; }
#hud .tags { display: flex; gap: 4px; }
#hud .tag { padding: 1px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; letter-spacing: 0.04em; }
#hud .tag.pause { background: #4b5263; }
#hud .tag.cam { background: #2d6cdf; }
#hud .tag.block { background: #c0392b; margin-left: 6px; }
#hud .lights { display: flex; gap: 6px; margin: 4px 0 12px; }
#hud .chip { flex: 1; padding: 3px 0; border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 6px;
    color: #7d8494; text-align: center; }
#hud .chip.on { border-color: #f2c14e; background: rgba(242, 193, 78, 0.16); color: #f8e3a6; }
#hud .keys { display: grid; grid-template-columns: auto 1fr; gap: 5px 10px; align-items: center;
    padding-top: 10px; border-top: 1px solid rgba(255, 255, 255, 0.12); color: #c4c8d2; }
#hud kbd { padding: 1px 6px; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 4px;
    background: rgba(255, 255, 255, 0.1); color: #fff; font: 11px Consolas, ui-monospace, monospace; text-align: center; }
#hud .sound { margin-top: 10px; color: #9aa1b1; font-size: 11px; }
#hud .sound.off { color: #f2c14e; }`;
document.head.appendChild(hudCss);

const hud = document.createElement('div');
hud.id = 'hud';
hud.innerHTML = `
<div class="row"><span class="time"><span data-k="time">0:00.0</span> <small>/ 2:08</small></span><span class="tags" data-k="tags"></span></div>
<div class="bar"><i data-k="bar"></i></div>
<div class="label">Shot</div>
<div class="shot"><span data-k="shot"></span><span class="tag block" data-k="block">BLOCKED</span></div>
<div class="label">Lighting</div>
<div class="lights"><span class="chip" data-k="l1">1 Ambient</span><span class="chip" data-k="l2">2 Diffuse</span><span class="chip" data-k="l3">3 Specular</span></div>
<div class="keys">
    <kbd>Space</kbd><span>Play / pause</span>
    <kbd>&larr; &rarr;</kbd><span>Mundur / maju 5 detik</span>
    <kbd>R</kbd><span>Ulang dari awal</span>
    <kbd>F</kbd><span>Free cam (geser dengan mouse)</span>
    <kbd>1 2 3</kbd><span>Ambient / diffuse / specular</span>
    <kbd>H</kbd><span>Sembunyikan HUD untuk rekam</span>
</div>
<div class="sound" data-k="sound"></div>`;
const ui = Object.fromEntries([...hud.querySelectorAll('[data-k]')].map((el) => [el.dataset.k, el]));
document.body.appendChild(hud);

let time = 0, playing = true, freeCam = false, showHud = true;

const audio = new Audio('assets/scene_audio.mp3');
audio.preload = 'auto';
const startAudio = () => { if (playing && time < END) audio.play().catch(() => {}); };

function updateHUD() {
    const mm = Math.floor(time / 60), ss = (time % 60).toFixed(1).padStart(4, '0');
    ui.time.textContent = `${mm}:${ss}`;
    ui.bar.style.width = `${(time / END) * 100}%`;
    ui.tags.innerHTML = (playing ? '' : '<span class="tag pause">PAUSE</span>')
        + (freeCam ? '<span class="tag cam">FREE CAM</span>' : '');
    ui.shot.textContent = shotName();
    ui.block.style.display = isBlocked() ? '' : 'none';
    ui.l1.classList.toggle('on', lighting.ambientOn);
    ui.l2.classList.toggle('on', lighting.diffuseOn);
    ui.l3.classList.toggle('on', lighting.specularOn);
    ui.sound.textContent = audio.paused ? 'Suara mati: klik layar atau tekan R' : 'Suara menyala';
    ui.sound.classList.toggle('off', audio.paused);
}

function seek(t) {
    time = THREE.MathUtils.clamp(t, 0, END);
    audio.currentTime = time;
    resetShot();
}

window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === ' ') playing = !playing;
    if (k === 'arrowright') seek(time + 5);
    if (k === 'arrowleft') seek(time - 5);
    if (k === 'r') { seek(0); playing = true; }
    if (k === 'f') {
        freeCam = !freeCam;
        controls.enabled = freeCam;
        controls.target.copy(curTarget);
        controls.update();
    }
    if (k === 'h') {
        showHud = !showHud;
        hud.style.display = showHud ? 'block' : 'none';
        camHelper.visible = showHud;
        colliderHelpers.forEach((hlp) => (hlp.visible = showHud));
    }
    if (k === '1') lighting.ambientOn = !lighting.ambientOn;
    if (k === '2') lighting.diffuseOn = !lighting.diffuseOn;
    if (k === '3') toggleSpecular();
    startAudio();
});
window.addEventListener('pointerdown', startAudio);

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

const startAt = new URLSearchParams(location.search).get('t');
if (startAt !== null) { seek(+startAt); playing = false; }

camHelper.visible = true;
colliderHelpers.forEach((hlp) => (hlp.visible = true));
if (new URLSearchParams(location.search).get('hud') === '0') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }));

// =====================================================================
// ANIMATION LOOP (pola Meet 7: dt dari time requestAnimationFrame)
// =====================================================================
camera.position.set(0, 6, 12);
var time_prev = 0;
function animate(now) {
    const dt = Math.min((now - time_prev) / 1000, 0.1);
    time_prev = now;
    const audioOn = !audio.paused && !audio.ended;
    if (playing && time < END) time = Math.min(audioOn ? audio.currentTime : time + dt, END);
    if (audioOn && (!playing || time >= END)) audio.pause();

    updateWorld(time, curTarget);
    if (freeCam) controls.update();
    else direct(time);
    updateHUD();

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

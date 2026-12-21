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
const hud = document.createElement('div');
hud.style.cssText = `position: fixed; top: 12px; left: 12px; padding: 10px 14px;
    background: rgba(0,0,0,0.7); color: white; font: 13px/1.6 monospace;
    pointer-events: none; white-space: pre-line;`;
document.body.appendChild(hud);

let time = 0, playing = true, freeCam = false, showHud = true;

const audio = new Audio('assets/scene_audio.mp3');
audio.preload = 'auto';
const startAudio = () => { if (playing && time < END) audio.play().catch(() => {}); };

function updateHUD() {
    const mm = Math.floor(time / 60), ss = (time % 60).toFixed(1).padStart(4, '0');
    hud.textContent = `${mm}:${ss} / 2:08 ${playing ? '' : '(PAUSE)'}${freeCam ? ' [FREE CAM]' : ''}
Shot: ${shotName()}${isBlocked() ? '  << BLOCKED' : ''}
Ambient ${lighting.ambientOn ? 'ON' : 'OFF'} | Diffuse ${lighting.diffuseOn ? 'ON' : 'OFF'} | Specular ${lighting.specularOn ? 'ON' : 'OFF'}
Space: pause | <-/->: seek 5s | R: restart | F: free cam | Suara: ${audio.paused ? 'OFF (klik / tekan R)' : 'ON'}
1/2/3: ambient/diffuse/specular | H: sembunyikan HUD (untuk rekam)`;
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

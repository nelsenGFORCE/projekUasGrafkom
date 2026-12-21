import * as THREE from 'three';

// =====================================================================
// CORE: renderer, scene, kamera, helper matematika
// =====================================================================

export const V3 = THREE.Vector3;
export const lerp = THREE.MathUtils.lerp;
export const seg = (t, a, b) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
export const ease = (p) => p * p * (3 - 2 * p);
export const PI = Math.PI;

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1000);

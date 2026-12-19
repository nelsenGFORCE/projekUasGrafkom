import * as THREE from 'three';

export const V3 = THREE.Vector3;
export const lerp = THREE.MathUtils.lerp;
export const seg = (t, a, b) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1); // progres 0..1 di [a, b]
export const ease = (p) => p * p * (3 - 2 * p); // smoothstep (ease-in-out)
export const PI = Math.PI;

// Setup canvas renderer (Meet 7) + shadow (Meet 9)
export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

// Setup scene dan camera
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1000);

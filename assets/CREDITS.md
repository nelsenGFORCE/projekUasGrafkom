# Kredit aset cutscene

Keempat sumber Sketchfab berikut mencantumkan [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Gunakan tabel ini untuk kredit di laporan UAS.

| Aset proyek | Model sumber | Pembuat di Sketchfab | Adaptasi proyek |
|---|---|---|---|
| `hela.glb` | [Hela (Textured) (Rigged)](https://sketchfab.com/3d-models/hela-textured-rigged-dff7776b50df4d1b80e905052d448a8d) | 3D MODELS (@3dworldz) | Senjata dilepas, ukuran dan orientasi disesuaikan, pose melompat dan mendarat. |
| `thor.glb` | [Thor(Textured)(Rigged)](https://sketchfab.com/3d-models/thortexturedrigged-7fc395b9b26c4d40bafa0d5221b26e9c) | 3D MODELS (@3dworldz) | Helm dan palu dilepas, warna kulit disesuaikan, rambut, lipatan jubah dan animasi ditambahkan. |
| Penutup mata di `thor.glb` | [Eye Patch (Free)](https://sketchfab.com/3d-models/eye-patch-free-0917312f25af436a8c016f0fb16b7133) | Nostradamus+ | Tekstur diperkecil, mesh disesuaikan dengan wajah dan diikat ke tulang kepala. |
| `odin.glb` | [Old Man](https://sketchfab.com/3d-models/old-man-08337cb73f6b4ee1a9bea99254a414e6) | Vladislav Kolesnikov (@VladislavKolesnikov), Ready Player Me | Pakaian diwarnai ulang, ditambah bagian mantel, rambut, janggut, animasi berjalan dan efek memudar. |

Identifikasi sumber Odin berdasarkan folder `old_man` dalam `tools/build_chars.py`, rig Wolf3D dan kecocokan jumlah segitiga (5.339). GLB hasil ekspor Blender tidak menyimpan tautan sumber aslinya.

## Model tambahan dan set

- `loki.glb` dan `soldier.glb` dibuat dari geometri prosedural dengan `tools/build_guards.mjs`. Bentuk helm, zirah dan palet mengacu pada gambar referensi yang disediakan, khususnya `1m45.4s.jpg` dan `1m54.2s.jpg`.
- Arsitektur, material, langit, rumput, aksesori, petir dan animasi tambahan dibuat di proyek menggunakan [Three.js](https://github.com/mrdoob/three.js/tree/r180) r180.
- Referensi visual berasal dari [Thor: Ragnarok (2017), “Thor Awakens His Power”](https://www.youtube.com/watch?v=HmRAN35mr8g), Marvel Studios. Gambar referensi tidak dimasukkan ke dalam distribusi proyek.

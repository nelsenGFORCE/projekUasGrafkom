"""Gabungkan dev.html + *.js + model GLB jadi satu index.html yang bisa dibuka langsung (double-click, file://).
Jalankan lagi setiap kali core/world/camera/main.js atau assets/*.glb berubah:  python tools/bundle.py
Three.js tetap dari CDN (butuh internet); audio tetap dibaca dari assets/scene_audio.mp3."""
import base64, json, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
mods = ['core', 'world', 'camera', 'main', 'assets/scenery', 'assets/sets', 'assets/characters']
src = {m: re.sub(r"'\./([\w/]+)\.js'", r"'\1'", (root / f'{m}.js').read_text(encoding='utf-8')) for m in mods}
# file:// tidak bisa fetch file lokal, jadi GLB disisipkan sebagai data URI lewat DefaultLoadingManager
src['core'] = ("import { DefaultLoadingManager } from 'three';\n"
               "DefaultLoadingManager.setURLModifier((u) => window.__GLB[u.split('/').pop()] || u);\n") + src['core']
glb = {p.name: 'data:model/gltf-binary;base64,' + base64.b64encode(p.read_bytes()).decode()
       for p in sorted((root / 'assets').glob('*.glb'))}

html = (root / 'dev.html').read_text(encoding='utf-8')
imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', html, re.S).group(1))['imports']
src_js = json.dumps(src).replace('</', '<\\/')  # jangan sampai menutup <script>
boot = f"""<script>
window.__GLB = {json.dumps(glb)};
const SRC = {src_js};
const map = {{ imports: {json.dumps(imports)} }};
for (const k in SRC) map.imports[k] = URL.createObjectURL(new Blob([SRC[k]], {{ type: 'text/javascript' }}));
const im = document.createElement('script'); im.type = 'importmap'; im.textContent = JSON.stringify(map);
document.head.appendChild(im);
const s = document.createElement('script'); s.type = 'module'; s.textContent = "import 'main';";
document.body.appendChild(s);
</script>"""
html = re.sub(r'\s*<script type="importmap">.*?</script>', '', html, flags=re.S)
html = html.replace('<script type="module" src="./main.js"></script>', boot)
html = html.replace('<head>', '<head>\n    <!-- DIBUAT OTOMATIS oleh tools/bundle.py dari dev.html + *.js. Jangan diedit; edit file sumbernya. -->', 1)
(root / 'index.html').write_text(html, encoding='utf-8')
print('index.html', round(len(html) / 1e6, 1), 'MB')

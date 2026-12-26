import { buildWorld } from './world.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const button = document.querySelector('#export');
const status = document.querySelector('#status');

button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    const W = await buildWorld({ ao: false, tick: async (_fraction, label) => {
      status.textContent = label;
      await new Promise(requestAnimationFrame);
    } });
    status.textContent = 'Writing Blender geometry and materials…';
    W.S.updateMatrixWorld(true);
    // These game-only shader attributes are not used by glTF materials, and
    // Blender 5.2's importer rejects their scalar custom-attribute payloads.
    const standardAttributes = new Set(['position', 'normal', 'uv', 'color', 'tangent', 'skinIndex', 'skinWeight']);
    W.S.traverse(object => {
      if (!object.isMesh || !object.geometry) return;
      for (const name of Object.keys(object.geometry.attributes)) {
        if (!standardAttributes.has(name)) object.geometry.deleteAttribute(name);
      }
    });
    const exporter = new GLTFExporter();
    const glb = await exporter.parseAsync(W.S, { binary: true, onlyVisible: true, trs: false, maxTextureSize: 4096 });
    const url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'saintgits-campus.glb';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    status.textContent = `Export complete (${(glb.byteLength / 1048576).toFixed(1)} MB). Import saintgits-campus.glb into Blender.`;
  } catch (error) {
    console.error(error);
    status.textContent = `Export failed: ${error.message}`;
  } finally {
    button.disabled = false;
  }
});

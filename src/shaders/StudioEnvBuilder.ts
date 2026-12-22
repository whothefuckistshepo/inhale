import * as THREE from 'three';

/**
 * Generates a high-contrast studio softbox cubemap on pure black so curved
 * crystal glass veils catch razor-sharp specular ribbons without washing out
 * the dark void or requiring external HDR assets.
 */
export function buildStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x000000);

  const addPanel = (
    w: number,
    h: number,
    color: number,
    intensity: number,
    pos: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0]
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
  };

  // Sharp overhead zenith slit
  addPanel(14, 1.4, 0xffffff, 4.2, [0, 9.5, 1.5]);
  // Key vertical softbox strip (upper-left)
  addPanel(2.0, 11.5, 0xf2f7ff, 3.8, [-8.5, 2.5, 5.2]);
  // Opposite crisp rim strip (right)
  addPanel(1.3, 12.0, 0xd8f0ff, 3.4, [8.8, 1.0, -3.5]);
  // Subtle rear crown rim
  addPanel(9.0, 1.8, 0xeef2ff, 2.6, [0, 5.8, -9.0]);
  // Delicate cool lower bounce
  addPanel(8.0, 2.2, 0x7cb8ff, 0.85, [0, -8.5, 4.5]);
  // Warm accent sliver to enrich thin-film dispersion
  addPanel(1.2, 6.0, 0xffe4c4, 1.8, [6.2, 4.2, 6.5]);

  const rt = pmrem.fromScene(envScene, 0.035);

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();

  return rt.texture;
}

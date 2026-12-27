import { Color, DirectionalLight, HemisphereLight, Object3D, PCFShadowMap, PerspectiveCamera } from "three";
import { assets, renderer, scene } from "clay";
import { paintPilot } from "../src/player/look";
import { updateToon } from "../src/player/toon";
import { KEY } from "../src/world/light";

scene.background = new Color(0xe4e7ee);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const sun = new DirectionalLight(0xffffff, 2.2);
sun.position.copy(KEY).multiplyScalar(8);
scene.add(sun);
scene.add(new HemisphereLight(0xffffff, 0x9aa0aa, 1.25));

const model = assets.gltf("assets/models/pilot.glb").scene;
scene.add(model);
model.traverse((o: Object3D): void => {
    if (o.name === "Body" || o.name === "Body outline" || o.name === "Pistol" || o.name === "Pistol outline") {
        o.visible = false;
    }
});
const { face } = paintPilot(model);
face.mood = 0.7;

const camera = new PerspectiveCamera(26, 1280 / 720, 0.05, 50);
// Same high 3/4 side angle the user sent to verify hair cap sealing & 3D baby face!
camera.position.set(1.15, 1.80, 0.35);
camera.lookAt(0, 1.50, 0);
camera.updateMatrixWorld(true);
model.updateMatrixWorld(true);
face.update(camera, 0.016);
updateToon(camera);
renderer.camera = camera;

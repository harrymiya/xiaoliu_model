import {
    Box3,
    Color,
    DirectionalLight,
    DoubleSide,
    HemisphereLight,
    Mesh,
    MeshLambertMaterial,
    MeshStandardMaterial,
    Object3D,
    PCFShadowMap,
    PerspectiveCamera,
    Vector3,
} from "three";
import { assets, renderer, scene } from "clay";
import { applyRosyFace, seatNoseRoot } from "../src/player/cleanDetails";
import { applyCleanEye } from "../src/player/cleanEye";
import { KEY } from "../src/world/light";

scene.background = new Color(0xeaecef);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;

const sun = new DirectionalLight(0xfff6ee, 2.15);
sun.position.copy(KEY).multiplyScalar(8);
scene.add(sun);
scene.add(new HemisphereLight(0xfff8f4, 0xd8bfc0, 1.45));

const model = assets.gltf("assets/models/ref_tripo.glb").scene;
model.rotation.y = -Math.PI / 2;

const matHair = new MeshStandardMaterial({ color: 0x312827, roughness: 0.54, metalness: 0.08, side: DoubleSide });
const matSkin = new MeshStandardMaterial({ color: 0xffd3bf, emissive: 0x4d1c16, emissiveIntensity: 0.24, roughness: 0.56, metalness: 0.0, side: DoubleSide });
const matBrow = new MeshStandardMaterial({ color: 0x261d1a, roughness: 0.72, metalness: 0.02, side: DoubleSide });
const matMouth = new MeshStandardMaterial({ color: 0xe39486, roughness: 0.50, metalness: 0.02, side: DoubleSide });
const matSuit = new MeshLambertMaterial({ color: 0x222026, emissive: 0x161419, emissiveIntensity: 0.55, side: DoubleSide });

model.traverse((o: Object3D): void => {
    if (o instanceof Mesh) {
        if (o.name === "tripo_part_27" || o.name === "tripo_part_29") {
            applyCleanEye(o);
        } else if (o.name === "tripo_part_4") {
            applyRosyFace(o);
        } else if (o.name === "tripo_part_21") {
            o.material = matSkin;
            seatNoseRoot(o);
            o.castShadow = false;
            o.receiveShadow = false;
        } else if (o.name === "tripo_part_0") {
            o.material = matHair;
        } else if (o.name === "tripo_part_19" || o.name === "tripo_part_22") {
            o.material = matBrow;
        } else if (o.name === "tripo_part_35") {
            o.material = matMouth;
        } else if (o.name === "tripo_part_12" || o.name === "tripo_part_14") {
            o.material = matSkin;
        } else {
            o.material = matSuit;
        }
    }
});

model.updateMatrixWorld(true);
const box = new Box3().setFromObject(model);
const size = new Vector3();
box.getSize(size);
model.position.y -= box.min.y;
scene.add(model);

const camera = new PerspectiveCamera(24, 1280 / 720, 0.05, 50);
// Low upward angle matching the user's screenshot to verify zero nose-bridge gap.
camera.position.set(0, 0.56, 0.62);
camera.lookAt(0, 0.725, 0);
camera.updateMatrixWorld(true);
renderer.camera = camera;

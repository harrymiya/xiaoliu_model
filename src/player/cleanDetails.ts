import { BufferAttribute, DataTexture, DoubleSide, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, SRGBColorSpace } from "three";

/**
 * Generates a crisp diagonal-striped charcoal & silver-white necktie texture
 * matching Xiao Liu's 2D reference (`///`).
 */
function createStripedTieTexture(): DataTexture {
    const size = 128;
    const data = new Uint8Array(size * size * 4);
    for (let py = 0; py < size; py++) {
        const v = py / (size - 1);
        for (let px = 0; px < size; px++) {
            const u = px / (size - 1);
            // Diagonal phase repeating cleanly down the tie
            const phase = (u * 2.2 + v * 5.2) % 1.0;
            // Thick charcoal band + thin crisp silver-white stripe + subtle narrow pinstripe
            let r = 34, g = 34, b = 42;
            if (phase > 0.42 && phase < 0.56) {
                r = 224; g = 226; b = 234;
            } else if (phase > 0.64 && phase < 0.69) {
                r = 148; g = 152; b = 166;
            }
            const idx = (py * size + px) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = 255;
        }
    }
    const tex = new DataTexture(data, size, size, RGBAFormat);
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.needsUpdate = true;
    return tex;
}

/**
 * Generates a warm rosy-peach face texture with soft radial cheek blush
 * matching Xiao Liu's 2D reference.
 */
function createRosyFaceTexture(): DataTexture {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    for (let py = 0; py < size; py++) {
        const v = py / (size - 1);
        for (let px = 0; px < size; px++) {
            const u = px / (size - 1);
            // Warm rosy peach-cream base
            let r = 255, g = 200, b = 178;

            // Soft rosy blush ovals on left and right cheeks
            const leftCheek = Math.hypot((u - 0.23) / 0.17, (v - 0.36) / 0.13);
            const rightCheek = Math.hypot((u - 0.77) / 0.17, (v - 0.36) / 0.13);
            const blush = Math.max(
                Math.max(0, 1 - leftCheek),
                Math.max(0, 1 - rightCheek),
            );
            const bAmt = blush * blush * 0.68;
            r = r * (1 - bAmt) + 250 * bAmt;
            g = g * (1 - bAmt) + 136 * bAmt;
            b = b * (1 - bAmt) + 134 * bAmt;

            // Very subtle soft warmth under chin
            const chin = Math.max(0, Math.min(1, (0.14 - v) / 0.14)) * 0.10;
            r -= chin * 18;
            g -= chin * 26;
            b -= chin * 24;

            const idx = (py * size + px) * 4;
            data[idx] = Math.round(Math.max(0, Math.min(255, r)));
            data[idx + 1] = Math.round(Math.max(0, Math.min(255, g)));
            data[idx + 2] = Math.round(Math.max(0, Math.min(255, b)));
            data[idx + 3] = 255;
        }
    }
    const tex = new DataTexture(data, size, size, RGBAFormat);
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.needsUpdate = true;
    return tex;
}

const stripedTieMat = new MeshStandardMaterial({
    map: createStripedTieTexture(),
    roughness: 0.56,
    metalness: 0.08,
    side: DoubleSide,
});

const rosyFaceMat = new MeshStandardMaterial({
    map: createRosyFaceTexture(),
    emissive: 0x5c1f18,
    emissiveIntensity: 0.30,
    roughness: 0.54,
    metalness: 0.0,
    side: DoubleSide,
});

function projectPlanarZY(mesh: Mesh, minZ: number, maxZ: number, minY: number, maxY: number): void {
    const pos = mesh.geometry.getAttribute("position");
    if (pos === undefined) { return; }
    const spanZ = Math.max(1e-5, maxZ - minZ);
    const spanY = Math.max(1e-5, maxY - minY);
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
        uv[i * 2] = (pos.getZ(i) - minZ) / spanZ;
        uv[i * 2 + 1] = (pos.getY(i) - minY) / spanY;
    }
    mesh.geometry = mesh.geometry.clone();
    mesh.geometry.setAttribute("uv", new BufferAttribute(uv, 2));
}

export function applyStripedTie(mesh: Mesh): void {
    // Shared tie bounds across tripo_part_20/28/30/32/33 so stripes flow continuously down the tie.
    projectPlanarZY(mesh, -0.04, 0.04, 0.48, 0.61);
    mesh.material = stripedTieMat;
}

export function applyRosyFace(mesh: Mesh): void {
    const pos = mesh.geometry.getAttribute("position");
    if (pos === undefined) { return; }
    let minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (y < minY) { minY = y; }
        if (y > maxY) { maxY = y; }
        if (z < minZ) { minZ = z; }
        if (z > maxZ) { maxZ = z; }
    }
    projectPlanarZY(mesh, minZ, maxZ, minY, maxY);

    // Smooth pinched shading normals around the inner eyebrows / glabella so forehead skin is silky-even.
    const nor = mesh.geometry.getAttribute("normal");
    if (nor !== undefined) {
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const az = Math.abs(pos.getZ(i));
            if (x > 0.075 && y > 0.780 && y < 0.838 && az < 0.052) {
                const ky = Math.max(0, 1 - Math.abs(y - 0.808) / 0.030);
                const kz = Math.max(0, 1 - az / 0.052);
                const k = ky * kz * 0.88;
                const nx = nor.getX(i) * (1 - k) + 0.96 * k;
                const ny = nor.getY(i) * (1 - k) + 0.16 * k;
                const nz = nor.getZ(i) * (1 - k) + Math.sign(pos.getZ(i)) * 0.18 * k;
                const len = Math.max(1e-5, Math.hypot(nx, ny, nz));
                nor.setXYZ(i, nx / len, ny / len, nz / len);
            }
        }
        nor.needsUpdate = true;
    }

    mesh.material = rosyFaceMat;
}

/**
 * Gently widens the upper shoulder cloth of the existing jacket torso mesh
 * (`tripo_part_1`) outward in Z so the shoulders smoothly cover the armhole
 * seams when the arms hang down — preserving the original smooth normals.
 */
export function widenJacketShoulders(mesh: Mesh): void {
    mesh.geometry = mesh.geometry.clone();
    const pos = mesh.geometry.getAttribute("position");
    if (pos === undefined) { return; }
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const az = Math.abs(z);
        if (y > 0.560 && az > 0.048) {
            const ky = Math.max(0, Math.min(1, (y - 0.560) / 0.045));
            const kz = Math.max(0, Math.min(1, (az - 0.048) / 0.040));
            const k = ky * kz;
            pos.setZ(i, z + Math.sign(z) * k * 0.015);
        }
    }
    pos.needsUpdate = true;
}

/**
 * Seats the existing nose mesh (`tripo_part_21`) smoothly into the face along
 * its rear rim vertices and slightly flares the rim so the seam sits flush
 * with zero gap — preserving original smooth normals.
 */
export function seatNoseRoot(mesh: Mesh): void {
    mesh.geometry = mesh.geometry.clone();
    const pos = mesh.geometry.getAttribute("position");
    if (pos === undefined) { return; }
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < pos.count; i++) {
        cy += pos.getY(i);
        cz += pos.getZ(i);
    }
    cy /= Math.max(1, pos.count);
    cz /= Math.max(1, pos.count);
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (x < 0.136) {
            const k = Math.max(0, Math.min(1, (0.136 - x) / 0.016));
            pos.setX(i, x - k * 0.014);
            pos.setY(i, cy + (y - cy) * (1 + k * 0.18));
            pos.setZ(i, cz + (z - cz) * (1 + k * 0.18));
        }
    }
    pos.needsUpdate = true;
}

/**
 * Seats both ear meshes (`tripo_part_12` / `tripo_part_14`) slightly deeper inward
 * toward the cheeks along their inner root rim so no thin gap shows from front or side.
 */
export function seatEarRoots(mesh: Mesh): void {
    mesh.geometry = mesh.geometry.clone();
    const pos = mesh.geometry.getAttribute("position");
    if (pos === undefined) { return; }
    let cz = 0;
    for (let i = 0; i < pos.count; i++) { cz += pos.getZ(i); }
    cz /= Math.max(1, pos.count);
    const side = cz >= 0 ? 1 : -1;
    for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i);
        // Pull the inner half of each ear gently toward the head center to seal the cheek seam.
        if (side * z < side * cz + 0.014) {
            const k = Math.max(0, Math.min(1, (side * cz + 0.014 - side * z) / 0.026));
            pos.setZ(i, z - side * k * 0.011);
        }
    }
    pos.needsUpdate = true;
}

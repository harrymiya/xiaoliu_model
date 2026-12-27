import { BufferAttribute, DataTexture, DoubleSide, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, SRGBColorSpace } from "three";

/**
 * Generates a clean, crisp 256x256 anime/chibi eye DataTexture matching Xiao Liu's
 * 2D reference: bright warm-white sclera, deep espresso-brown iris with subtle warm
 * amber lower glow, dark pupil, and crisp upper-left round catchlight.
 */
function createCleanEyeTexture(): DataTexture {
    const size = 256;
    const data = new Uint8Array(size * size * 4);

    for (let py = 0; py < size; py++) {
        // v in [0, 1], 0 = bottom, 1 = top
        const v = py / (size - 1);
        for (let px = 0; px < size; px++) {
            // u in [0, 1], 0 = left, 1 = right
            const u = px / (size - 1);

            // Base warm-white sclera
            let r = 250;
            let g = 247;
            let b = 244;

            // Very soft upper-eyelid occlusion shadow along the top of the eye
            const topShade = Math.max(0, Math.min(1, (v - 0.72) / 0.28));
            r -= topShade * 28;
            g -= topShade * 32;
            b -= topShade * 26;

            // Larger, slightly wider upright iris matching Xiao Liu's 2D reference
            const dx = (u - 0.50) * 0.98;
            const dy = (v - 0.48) * 0.92;
            const dist = Math.hypot(dx, dy);

            const irisR = 0.45;
            const pupilR = 0.25;

            if (dist < irisR) {
                const edge = Math.max(0, Math.min(1, (irisR - dist) / 0.025));
                // Rich warm espresso-brown iris with subtle amber crescent near bottom
                const amber = Math.max(0, Math.min(1, (0.50 - v) / 0.26)) * 0.45;
                let ir = 58 + amber * 56;
                let ig = 31 + amber * 28;
                let ib = 22 + amber * 12;

                // Soft dark outer limbal ring
                const rim = Math.max(0, Math.min(1, (dist - (irisR - 0.045)) / 0.045));
                ir *= 1 - rim * 0.45;
                ig *= 1 - rim * 0.45;
                ib *= 1 - rim * 0.45;

                // Deep dark pupil
                if (dist < pupilR) {
                    const pEdge = Math.max(0, Math.min(1, (pupilR - dist) / 0.02));
                    ir = ir * (1 - pEdge) + 20 * pEdge;
                    ig = ig * (1 - pEdge) + 11 * pEdge;
                    ib = ib * (1 - pEdge) + 8 * pEdge;
                }

                r = r * (1 - edge) + ir * edge;
                g = g * (1 - edge) + ig * edge;
                b = b * (1 - edge) + ib * edge;
            }

            // Crisp round primary catchlight (upper-left)
            const c1 = Math.hypot(u - 0.37, v - 0.64);
            if (c1 < 0.092) {
                const k = Math.max(0, Math.min(1, (0.092 - c1) / 0.018));
                r = r * (1 - k) + 255 * k;
                g = g * (1 - k) + 255 * k;
                b = b * (1 - k) + 255 * k;
            }

            // Tiny soft secondary highlight (lower-right)
            const c2 = Math.hypot(u - 0.62, v - 0.34);
            if (c2 < 0.032) {
                const k = Math.max(0, Math.min(1, (0.032 - c2) / 0.012)) * 0.65;
                r = r * (1 - k) + 255 * k;
                g = g * (1 - k) + 248 * k;
                b = b * (1 - k) + 240 * k;
            }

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

/**
 * Generates a closed happy/calm eyelid texture matching Xiao Liu's warm rosy skin
 * with a clean dark-brown curved lash line so blinking looks crisp and never flickers.
 */
function createClosedEyeTexture(): DataTexture {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    for (let py = 0; py < size; py++) {
        const v = py / (size - 1);
        for (let px = 0; px < size; px++) {
            const u = px / (size - 1);
            // Warm rosy skin matching matSkin / rosyFaceMat
            let r = 255;
            let g = 202;
            let b = 180;
            // Smooth downward-curved dark-brown closed eyelid lash line spanning full eye width corner-to-corner.
            const curveY = 0.44 + Math.pow((u - 0.5) * 2.0, 2) * 0.08;
            const d = Math.abs(v - curveY);
            if (d < 0.056) {
                const k = Math.max(0, Math.min(1, (0.056 - d) / 0.018));
                r = r * (1 - k) + 34 * k;
                g = g * (1 - k) + 22 * k;
                b = b * (1 - k) + 18 * k;
            }
            const idx = (py * size + px) * 4;
            data[idx] = Math.round(r);
            data[idx + 1] = Math.round(g);
            data[idx + 2] = Math.round(b);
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

const openEyeTex = createCleanEyeTexture();
const closedEyeTex = createClosedEyeTexture();

const sharedEyeMat = new MeshStandardMaterial({
    map: openEyeTex,
    roughness: 0.14,
    metalness: 0.04,
    side: DoubleSide,
});

const closedEyeMat = new MeshStandardMaterial({
    map: closedEyeTex,
    emissive: 0x5c1f18,
    emissiveIntensity: 0.30,
    roughness: 0.54,
    metalness: 0.0,
    side: DoubleSide,
});

const eyeMeshes: Mesh[] = [];

/** Cleanly switches both eyes between open and closed eyelid textures (zero SkinnedMesh flicker!). */
export function setEyesClosed(closed: boolean): void {
    const target = closed ? closedEyeMat : sharedEyeMat;
    for (const m of eyeMeshes) {
        if (m.material !== target) {
            m.material = target;
        }
    }
}

/** Independently controls left/right eye open or closed state (for Wink / Happy expressions). */
export function setEyesState(leftClosed: boolean, rightClosed: boolean): void {
    for (const m of eyeMeshes) {
        const isLeft = m.name === "tripo_part_27";
        const target = (isLeft ? leftClosed : rightClosed) ? closedEyeMat : sharedEyeMat;
        if (m.material !== target) {
            m.material = target;
        }
    }
}

/**
 * Re-projects a Tripo eye mesh's UVs cleanly from its front-facing local (z, y)
 * coordinates so shattered AI UV islands disappear completely, and applies the
 * clean procedural eye material.
 */
export function applyCleanEye(mesh: Mesh): void {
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
    const spanZ = Math.max(1e-5, maxZ - minZ);
    const spanY = Math.max(1e-5, maxY - minY);
    const midZ = (minZ + maxZ) * 0.5;
    const midY = (minY + maxY) * 0.5;
    // Isotropic scale so the iris/pupil remain mathematically circular on wide eye meshes.
    const iso = Math.max(spanZ, spanY) * 0.85;
    // Shift both pupils closer inward toward the nose bridge (viewer-left eye right, viewer-right eye left).
    const gazeShift = mesh.name === "tripo_part_27" ? 0.13 : -0.13;

    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
        uv[i * 2] = 0.5 - (pos.getZ(i) - midZ) / iso + gazeShift;
        uv[i * 2 + 1] = 0.5 + (pos.getY(i) - midY) / iso;
    }

    mesh.geometry = mesh.geometry.clone();
    mesh.geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    mesh.material = sharedEyeMat;
    eyeMeshes.push(mesh);
}

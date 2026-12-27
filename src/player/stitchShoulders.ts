import {
    BufferAttribute,
    BufferGeometry,
    Material,
    SkinnedMesh,
    Vector3,
} from "three";

type Sample = {
    pos: Vector3;
    nor: Vector3;
    si: [number, number, number, number];
    sw: [number, number, number, number];
    angle: number;
};

function readSamples(
    mesh: SkinnedMesh,
    filter: (x: number, y: number, z: number) => boolean,
    cx: number,
    cy: number,
): Sample[] {
    const g = mesh.geometry;
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const si = g.getAttribute("skinIndex");
    const sw = g.getAttribute("skinWeight");
    if (pos === undefined || nor === undefined || si === undefined || sw === undefined) {
        return [];
    }
    const out: Sample[] = [];
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (!filter(x, y, z)) { continue; }
        out.push({
            pos: new Vector3(x, y, z),
            nor: new Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)),
            si: [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)],
            sw: [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)],
            angle: Math.atan2(y - cy, x - cx),
        });
    }
    return out;
}

function pickAtAngle(samples: Sample[], targetAngle: number, side: number, preferOuter: boolean): Sample {
    let best = samples[0];
    let bestScore = Infinity;
    for (const s of samples) {
        let da = Math.abs(s.angle - targetAngle);
        if (da > Math.PI) { da = 2 * Math.PI - da; }
        // Slightly prefer vertices closest to the seam edge in Z.
        const zEdge = preferOuter ? -side * s.pos.z : side * s.pos.z;
        const score = da * 2.5 + zEdge * 0.4;
        if (score < bestScore) {
            bestScore = score;
            best = s;
        }
    }
    return best;
}

function buildBridge(
    torso: SkinnedMesh,
    sleeve: SkinnedMesh,
    side: number,
    mat: Material,
): SkinnedMesh | undefined {
    const cx = -0.015;
    const cy = 0.568;
    const torsoRing = readSamples(
        torso,
        (_x, y, z) => side * z > 0.068 && y > 0.525 && y < 0.625,
        cx,
        cy,
    );
    const sleeveRing = readSamples(
        sleeve,
        (_x, y, z) => side * z < 0.125 && y > 0.520 && y < 0.630,
        cx,
        cy,
    );
    if (torsoRing.length < 6 || sleeveRing.length < 6) {
        return undefined;
    }

    const N = 40;
    const positions: number[] = [];
    const normals: number[] = [];
    const skinIndices: number[] = [];
    const skinWeights: number[] = [];
    const indices: number[] = [];

    const pushVert = (s: Sample, isTorso: boolean): void => {
        positions.push(s.pos.x, s.pos.y, s.pos.z);
        // Smooth blended shoulder normal facing smoothly outward/upward so shading transitions seamlessly.
        const outDir = new Vector3(
            s.pos.x * 0.35,
            Math.max(0.25, (s.pos.y - cy) * 1.4 + 0.35),
            side * 0.45,
        ).normalize();
        const smooth = s.nor.clone().normalize().lerp(outDir, isTorso ? 0.55 : 0.72).normalize();
        normals.push(smooth.x, smooth.y, smooth.z);
        skinIndices.push(s.si[0], s.si[1], s.si[2], s.si[3]);
        skinWeights.push(s.sw[0], s.sw[1], s.sw[2], s.sw[3]);
    };

    for (let i = 0; i < N; i++) {
        const a = -Math.PI + (i / N) * Math.PI * 2;
        pushVert(pickAtAngle(torsoRing, a, side, true), true);
        pushVert(pickAtAngle(sleeveRing, a, side, false), false);
    }

    for (let i = 0; i < N; i++) {
        const i0 = i * 2;
        const i1 = i0 + 1;
        const next = ((i + 1) % N) * 2;
        const j0 = next;
        const j1 = next + 1;
        indices.push(i0, i1, j0, j0, i1, j1);
    }

    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    geo.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(skinIndices), 4));
    geo.setAttribute("skinWeight", new BufferAttribute(new Float32Array(skinWeights), 4));
    geo.setIndex(indices);

    const bridge = new SkinnedMesh(geo, mat);
    bridge.name = side > 0 ? "ShoulderStitch_L" : "ShoulderStitch_R";
    // Disable self-shadowing on the bridge strip so zero dark shadow facets appear at the seam.
    bridge.castShadow = false;
    bridge.receiveShadow = false;
    if (torso.skeleton === undefined) {
        return undefined;
    }
    bridge.bind(torso.skeleton, torso.bindMatrix);
    return bridge;
}

/**
 * Stitches real skinned triangle strips directly between the existing jacket
 * torso (`tripo_part_1`) and both sleeves (`tripo_part_6` / `tripo_part_7`)
 * using their original boundary vertices, normals, and Mixamo bone weights.
 * Zero added primitives, zero lapel/pocket distortion.
 */
export function stitchSuitShoulders(
    torso: SkinnedMesh,
    sleeveL: SkinnedMesh | undefined,
    sleeveR: SkinnedMesh | undefined,
    mat: Material,
): SkinnedMesh[] {
    const out: SkinnedMesh[] = [];
    if (sleeveL !== undefined) {
        const b = buildBridge(torso, sleeveL, 1, mat);
        if (b !== undefined) { out.push(b); }
    }
    if (sleeveR !== undefined) {
        const b = buildBridge(torso, sleeveR, -1, mat);
        if (b !== undefined) { out.push(b); }
    }
    return out;
}

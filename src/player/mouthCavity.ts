import {
    BufferAttribute,
    BufferGeometry,
    DoubleSide,
    Group,
    Mesh,
    MeshStandardMaterial,
    Object3D,
    SphereGeometry,
} from "three";

export type MouthDispFn = (ry: number, rz: number) => [number, number, number];

export type MouthInterior = {
    group: Group;
    upperTeeth: Mesh;
    lowerTeeth: Mesh;
    cavity: Mesh;
    setOpenAmount: (open: number, widthScale: number, offsetY?: number, offsetX?: number, disp?: MouthDispFn) => void;
};

/**
 * Replaces the fragmented 17-shard `tripo_part_35` lip patch with two real,
 * smooth procedural 3D lips (`upperLip` and `lowerLip`) seated right inside the
 * measured mouth opening of `tripo_part_4`, plus a recessed dark inner mouth
 * backing plate tucked behind the face so it can never protrude like a blob.
 */
export function attachMouthInterior(model: Object3D, headBone: Object3D): MouthInterior {
    const group = new Group();
    group.name = "XiaoLiuMouthInterior";

    // Hide the messy 17-shard original patch so the real two-lip mouth shows cleanly.
    const oldMouth = model.getObjectByName("tripo_part_35");
    if (oldMouth !== undefined) {
        oldMouth.visible = false;
    }

    // Match `matSkin` lighting exactly; vertex colors are converted sRGB -> linear (`c ** 2.2`)
    // so the outer edge melts seamlessly into the face and the inner edge glows healthy rosy-peach.
    const matLip = new MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x5c1f18,
        emissiveIntensity: 0.30,
        roughness: 0.54,
        metalness: 0.0,
        vertexColors: true,
        side: DoubleSide,
    });
    const matCavity = new MeshStandardMaterial({
        color: 0x4b1d1b,
        emissive: 0x220a09,
        emissiveIntensity: 0.20,
        roughness: 0.95,
        metalness: 0.0,
        side: DoubleSide,
    });
    const matTongue = new MeshStandardMaterial({
        color: 0xd4766e,
        emissive: 0x3b1310,
        emissiveIntensity: 0.22,
        roughness: 0.68,
        metalness: 0.0,
        side: DoubleSide,
    });
    const matTeeth = new MeshStandardMaterial({
        color: 0xf8f6f2,
        roughness: 0.35,
        metalness: 0.02,
        side: DoubleSide,
    });

    // Separate top and bottom parabolas fitted directly to `tripo_part_4`'s real mouth-hole vertices via Python.
    const topX = (z: number): number => 0.1307 - 12.35 * z * z;
    const topY = (z: number): number => 0.6953 + 6.63 * z * z;
    const botX = (z: number): number => 0.1266 - 8.58 * z * z;
    const botY = (z: number): number => 0.6880 + 7.97 * z * z;

    const SEG_Z = 40;
    const HALF_Z = 0.0455;
    const ROWS = 3; // 3 rows per lip: outer collar (tucked behind skin), rounded cushion, inner parting edge.

    const makeStrip = (
        name: string,
        mat: MeshStandardMaterial,
        rows: number,
        withColors: boolean,
    ): { mesh: Mesh; pos: BufferAttribute } => {
        const geom = new BufferGeometry();
        const vertCount = (SEG_Z + 1) * rows;
        const pos = new Float32Array(vertCount * 3);
        const indices: number[] = [];
        for (let r = 0; r < rows - 1; r++) {
            for (let i = 0; i < SEG_Z; i++) {
                const a = r * (SEG_Z + 1) + i;
                const b = a + (SEG_Z + 1);
                const c = a + 1;
                const d = b + 1;
                indices.push(a, c, b, b, c, d);
            }
        }
        const attr = new BufferAttribute(pos, 3);
        geom.setAttribute("position", attr);
        geom.setIndex(indices);
        if (withColors) {
            const colors = new Float32Array(vertCount * 3);
            const toLinear = (hex: number): [number, number, number] => [
                Math.pow(((hex >> 16) & 255) / 255, 2.2),
                Math.pow(((hex >> 8) & 255) / 255, 2.2),
                Math.pow((hex & 255) / 255, 2.2),
            ];
            // Row 0 = exact skin tone (0xffc8b2), Row 1 = soft healthy rosy-peach (0xf29f8d),
            // Row 2 = warm natural coral-rose inner lip (0xdf7b6e).
            const rowRgb: [number, number, number][] = [
                toLinear(0xffc8b2),
                toLinear(0xf29f8d),
                toLinear(0xdf7b6e),
            ];
            const skinLin = rowRgb[0];
            for (let r = 0; r < rows; r++) {
                const [cr, cg, cb] = rowRgb[Math.min(r, rowRgb.length - 1)];
                for (let i = 0; i <= SEG_Z; i++) {
                    // Gently blend corners back to pure face skin tone so ends never look like blunt strips.
                    const u = (i / SEG_Z) * 2 - 1;
                    const cornerBlend = Math.pow(Math.abs(u), 2.2);
                    const idx = (r * (SEG_Z + 1) + i) * 3;
                    colors[idx] = cr + (skinLin[0] - cr) * cornerBlend;
                    colors[idx + 1] = cg + (skinLin[1] - cg) * cornerBlend;
                    colors[idx + 2] = cb + (skinLin[2] - cb) * cornerBlend;
                }
            }
            geom.setAttribute("color", new BufferAttribute(colors, 3));
        }
        const mesh = new Mesh(geom, mat);
        mesh.name = name;
        return { mesh, pos: attr };
    };

    // 1. Recessed inner mouth backing plate tucked cleanly BEHIND the face hole (never leaks above/below lips).
    const backing = makeStrip("XiaoLiuMouthCavity", matCavity, 2, false);
    for (let i = 0; i <= SEG_Z; i++) {
        const s = (i / SEG_Z) * 2 - 1;
        const z = s * 0.041;
        const bx = (topX(z) + botX(z)) * 0.5 - 0.0085;
        backing.pos.setXYZ(i, bx, topY(z) + 0.0025, z);
        backing.pos.setXYZ((SEG_Z + 1) + i, bx, botY(z) - 0.0025, z);
    }
    backing.pos.needsUpdate = true;
    backing.mesh.geometry.computeVertexNormals();
    group.add(backing.mesh);

    // 2. Soft tongue tucked deeply inside the recessed cavity behind the lower lip.
    const tongue = new Mesh(new SphereGeometry(0.015, 14, 10), matTongue);
    tongue.name = "XiaoLiuTongue";
    tongue.scale.set(0.16, 0.20, 0.85);
    tongue.position.set(0.1195, 0.6892, 0.0);
    group.add(tongue);

    // 3. Separate upper & lower smoothly rounded 3D lips anchored seamlessly behind the real face hole rim.
    const upperLip = makeStrip("XiaoLiuUpperLip", matLip, ROWS, true);
    const lowerLip = makeStrip("XiaoLiuLowerLip", matLip, ROWS, true);
    group.add(upperLip.mesh);
    group.add(lowerLip.mesh);

    // Hidden placeholder meshes kept for API compatibility.
    const upperTeeth = new Mesh(new SphereGeometry(0.004, 6, 4), matTeeth);
    upperTeeth.visible = false;
    group.add(upperTeeth);
    const lowerTeeth = new Mesh(new SphereGeometry(0.004, 6, 4), matTeeth);
    lowerTeeth.visible = false;
    group.add(lowerTeeth);

    model.add(group);
    model.updateMatrixWorld(true);
    headBone.attach(group);
    group.visible = true;

    const updateLips = (open: number, widthScale: number, _offsetY: number, _offsetX: number, disp?: MouthDispFn): void => {
        const clamped = Math.max(0, Math.min(1, open));
        // Parting height: closed meets tightly with tiny overlap; open parts cleanly into two real lips.
        const maxGap = 0.0068 * clamped;
        const applyDisp = (x: number, y: number, z: number): [number, number, number] => {
            if (disp === undefined) { return [x, y, z]; }
            const [dx, dy, dz] = disp(y, z);
            return [x + dx, y + dy, z + dz];
        };

        // Move backing plate with the exact same face displacement, tucked strictly INSIDE the mouth hole
        // so it can never peek through any tiny pinhole on the upper or lower face rim.
        for (let i = 0; i <= SEG_Z; i++) {
            const s = (i / SEG_Z) * 2 - 1;
            const z = s * 0.036;
            const bx = (topX(z) + botX(z)) * 0.5 - 0.0085;
            const [x0, y0, z0] = applyDisp(bx, topY(z) - 0.0004, z);
            const [x1, y1, z1] = applyDisp(bx, botY(z) + 0.0004, z);
            backing.pos.setXYZ(i, x0, y0, z0);
            backing.pos.setXYZ((SEG_Z + 1) + i, x1, y1, z1);
        }
        backing.pos.needsUpdate = true;
        backing.mesh.geometry.computeVertexNormals();

        for (let i = 0; i <= SEG_Z; i++) {
            const u = (i / SEG_Z) * 2 - 1; // -1..1
            const zBase = u * HALF_Z;
            const tx = topX(zBase);
            const bx = botX(zBase);
            const ty = topY(zBase);
            const by = botY(zBase);

            // Taper both lip thickness and forward fullness smoothly from plump center to delicate thin corners.
            const thin = Math.pow(Math.max(0, 1 - u * u), 1.45);
            const smoothArch = Math.cos(u * Math.PI * 0.5);
            const midY = (ty + by) * 0.5;
            const halfRimH = (ty - by) * 0.5;
            const topRimY = midY + (halfRimH + 0.0002) * thin;
            const botRimY = midY - (halfRimH + 0.0002) * thin;

            // Keep outer collars anchored behind the face rim while gently tapering extra height at corners.
            const collarFade = 0.28 + 0.72 * smoothArch;
            const topCollarY = Math.max(topRimY, ty) + 0.0034 * collarFade;
            const botCollarY = Math.min(botRimY, by) - 0.0024 * collarFade;

            // Smooth continuous parting curves:
            // - Upper lip center is sleek & THIN (smooth arc, no tab step).
            // - Lower lip center is fuller & THICK (soft rounded cushion).
            const openCurve = Math.pow(smoothArch, 0.92);
            const upperEdgeY = ty - 0.0006 * openCurve + maxGap * 0.14 * openCurve;
            const lowerTargetCenter = Math.max(by + 0.0004, midY - maxGap * 0.56);
            const lowerEdgeY = midY + (lowerTargetCenter - midY) * openCurve;

            const u0 = i;
            const u1 = (SEG_Z + 1) + i;
            const u2 = 2 * (SEG_Z + 1) + i;
            const cornerTuck = Math.pow(Math.max(0, (Math.abs(u) - 0.68) / 0.32), 1.5);
            // Push upper lip's inner row cleanly clear of `tripo_part_4`'s hole rim so the face mesh
            // cannot cut two vertical steps at |z| = 0.015, while keeping the outer collar tucked behind skin.
            const upperCushionOut = 0.0012 * (1 - cornerTuck) - 0.0010 * cornerTuck;
            const upperInnerOut = 0.0014 * (1 - cornerTuck) - 0.0012 * cornerTuck;
            const lowerCushionOut = 0.0010 * (1 - cornerTuck) - 0.0010 * cornerTuck;
            const lowerInnerOut = 0.0006 * (1 - cornerTuck) - 0.0012 * cornerTuck;

            // Upper lip: thin, sleek, continuous smooth curve from corner to corner.
            const [ux0, uy0, uz0] = applyDisp(tx - 0.0012, topCollarY, zBase);
            const [ux1, uy1, uz1] = applyDisp(tx + upperCushionOut, ty + 0.0004 * thin, zBase);
            const [ux2, uy2, uz2] = applyDisp(tx + upperInnerOut, upperEdgeY, zBase);
            upperLip.pos.setXYZ(u0, ux0, uy0, uz0);
            upperLip.pos.setXYZ(u1, ux1, uy1, uz1);
            upperLip.pos.setXYZ(u2, ux2, uy2, uz2);

            // Lower lip: noticeably thicker, fuller soft cushion in the center, tapering smoothly to thin corners.
            const [lx0, ly0, lz0] = applyDisp(bx - 0.0018, botCollarY, zBase);
            const [lx1, ly1, lz1] = applyDisp(bx + lowerCushionOut, botRimY - 0.0012 * thin, zBase);
            const [lx2, ly2, lz2] = applyDisp(bx + lowerInnerOut, lowerEdgeY, zBase);
            lowerLip.pos.setXYZ(u0, lx0, ly0, lz0);
            lowerLip.pos.setXYZ(u1, lx1, ly1, lz1);
            lowerLip.pos.setXYZ(u2, lx2, ly2, lz2);
        }
        upperLip.pos.needsUpdate = true;
        lowerLip.pos.needsUpdate = true;
        upperLip.mesh.geometry.computeVertexNormals();
        lowerLip.mesh.geometry.computeVertexNormals();

        // Tongue stays recessed well inside the mouth cavity, never poking through the chin.
        const [tdx, tdy] = applyDisp(0.1195, 0.6892 + clamped * 0.0008, 0.0);
        tongue.visible = clamped > 0.28;
        tongue.position.set(tdx, tdy, 0.0);
        void widthScale;
    };

    updateLips(0, 1.0, 0, 0);

    const setOpenAmount = (open: number, widthScale: number, offsetY = 0, offsetX = 0, disp?: MouthDispFn): void => {
        const clamped = Math.max(0, Math.min(1, open));
        updateLips(clamped, widthScale, offsetY, offsetX, disp);
    };

    return { group, upperTeeth, lowerTeeth, cavity: backing.mesh, setOpenAmount };
}

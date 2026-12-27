import { Color, Quaternion, Vector3 } from "three";
import { task } from "clay";
import { SKIN, tone } from "../src/player/toon";
import { Figure, LEG, flesh } from "./figure";
import { FINGERS } from "./fingers";
import { Field, ball, carve, melt } from "./form";
import { Glove } from "./hands";
import { FLESH, Hang, Load, attach } from "./kit";
import { ARMS_DOWN, Rig } from "./rig";
import { Sculpt, Stamp, clamp, mix, smoothstep } from "./sculpt";
import { sheets } from "./seams";
import { even } from "./wrap";

/**
 * Complete seamless bare anime base body (素体) matching `figure.ts` so every
 * modular outfit piece fits cleanly on top.
 *
 * Built as ONE continuous signed-distance field from neck to soles (no hip/crotch
 * seam), with subtle anatomical sculpting landmarks (clavicles, ribcage, navel,
 * scapulae, spine furrow, glutes, knee/patella, calf taper, foot arch) for a
 * professional 3D dressing/animation mannequin base.
 */

const wide = even(LEG, 1, 0.016);
const fore = even(LEG, 2, 0.016);
const rear = even(LEG, 3, 0.016);
const sway = even(LEG, 4, 0.016);

const CROTCH = 0.873;
const THIGH_TOP = 0.875;
const KNEE = 0.512;

/** Builds one seamless full-body SDF (upper body + pelvis + legs + arched feet). */
function fullBodyField(fig: Figure): {
    field: Field;
    midX: (y: number) => number;
    midZ: (y: number) => number;
    ankleY: number;
    ankleZ: number;
} {
    const hipAt = fig.bone(1, 0.905);
    const kneeAt = fig.bone(1, KNEE);
    const footAt = fig.bone(1, 0.100);
    const ankleY = footAt.y;
    const ankleZ = footAt.z;

    const midX = (y: number): number => {
        if (y > KNEE) {
            return mix(kneeAt.x, hipAt.x, (y - KNEE) / (hipAt.y - KNEE)) + sway(Math.min(y, 0.92));
        }
        if (y > ankleY) {
            return mix(footAt.x, kneeAt.x, (y - ankleY) / (KNEE - ankleY)) + sway(y);
        }
        return footAt.x;
    };
    const midZ = (y: number): number => {
        if (y > KNEE) {
            return mix(kneeAt.z, hipAt.z, (y - KNEE) / (hipAt.y - KNEE));
        }
        if (y > ankleY) {
            return mix(footAt.z, kneeAt.z, (y - ankleY) / (KNEE - ankleY));
        }
        return footAt.z;
    };

    /** Smooth anatomical mannequin foot for the left side (`ax >= 0`), flat contact sole with gentle inner arch. */
    const footGap = (ax: number, y: number, z: number): number => {
        const cx = footAt.x;
        const dx = ax - cx;
        const dz = z - ankleZ;
        const t = clamp((dz + 0.044) / 0.176, 0, 1);
        const hw = mix(0.024, 0.036, Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.65)) * (1 - 0.52 * Math.pow(Math.max(0, (t - 0.78) / 0.22), 2));
        const top = mix(0.068, 0.023, Math.pow(t, 0.78));
        // Gentle medial (inner) arch lift on the inner side (`dx < 0`).
        const archT = Math.exp(-Math.pow((dz - 0.030) / 0.032, 2));
        const archLift = 0.0085 * archT * smoothstep(0.010, -0.022, dx);
        const zClamped = clamp(dz, -0.044, 0.132);
        const yClamped = clamp(y, archLift, top);
        const midY = (top + archLift) * 0.5;
        const hy = Math.max(0.011, (top - archLift) * 0.5);
        const a = dx / Math.max(0.012, hw);
        const b = (yClamped - midY) / hy;
        const l = Math.sqrt(a * a + b * b);
        const g = Math.sqrt((a * a) / (hw * hw) + (b * b) / (hy * hy));
        let d = g < 1e-6 ? -Math.min(hw, hy) : (l * (l - 1)) / g;
        if (y < archLift) {
            d = Math.hypot(Math.max(0, d), archLift - y) + Math.min(0, d);
        } else if (y > top) {
            d = Math.hypot(Math.max(0, d), y - top) + Math.min(0, d);
        }
        if (dz !== zClamped) {
            d = Math.hypot(Math.max(0, d), dz - zClamped) + Math.min(0, d);
        }
        return Math.max(d, archLift - y);
    };

    const legGap = (ax: number, y: number, z: number): number => {
        const yy = clamp(y, 0.100, 0.920);
        const u = ax - midX(yy);
        const v = z - midZ(yy);
        const w = wide(yy);
        const d = v > 0 ? fore(yy) : rear(yy);
        const p = u / w;
        const q = v / d;
        const l = Math.sqrt(p * p + q * q);
        const g = Math.sqrt((p * p) / (w * w) + (q * q) / (d * d));
        let gap = g < 1e-6 ? -Math.min(w, d) : (l * (l - 1)) / g;

        // Subtle patella (kneecap) definition on the front of the knee.
        if (y > 0.47 && y < 0.56 && v > 0) {
            const ky = (y - 0.515) / 0.026;
            const kx = u / 0.022;
            gap -= 0.0028 * Math.exp(-(kx * kx + ky * ky)) * smoothstep(0.0, 0.025, v);
        }
        // Subtle ankle malleoli (inner/outer ankle bones).
        if (y > 0.085 && y < 0.145) {
            const outer = Math.exp(-Math.pow((u - 0.022) / 0.012, 2) - Math.pow((y - 0.106) / 0.014, 2));
            const inner = Math.exp(-Math.pow((u + 0.022) / 0.012, 2) - Math.pow((y - 0.114) / 0.014, 2));
            gap -= 0.0026 * (outer + inner) * smoothstep(0.020, 0.002, Math.abs(v));
        }
        // Subtle calf (gastrocnemius) fullness behind the upper shin.
        if (y > 0.25 && y < 0.46 && v < 0) {
            const cy = (y - 0.375) / 0.068;
            gap -= 0.0032 * Math.exp(-(cy * cy)) * smoothstep(0.0, -0.028, v);
        }

        if (y > THIGH_TOP) {
            gap += 7 * (y - THIGH_TOP) * (y - THIGH_TOP);
        }
        if (y < 0.085) {
            gap += 6 * (0.085 - y) * (0.085 - y);
        }
        return gap;
    };

    const field: Field = (x, y, z) => {
        const ax = Math.abs(x);
        const leg = y < 0.155 ? melt(legGap(ax, y, z), footGap(ax, y, z), 0.022) : legGap(ax, y, z);

        if (y < 0.80) {
            return leg;
        }

        // Upper body from fig.body, smoothly clipped at the bottom so there is NO flat seam cap at y = 0.84.
        let upper = -melt(-fig.body(x, y, z), y - CROTCH, 0.052);

        // Subtle anatomical sculpting landmarks on the trunk:
        if (y > 0.82 && y < 1.44 && ax < 0.16) {
            // Clavicle (collarbone) ridges running gently outward & slightly up.
            if (z > -0.02 && y > 1.33 && y < 1.41) {
                const clY = 1.362 + 0.18 * ax;
                const ridge = Math.exp(-Math.pow((y - clY) / 0.0085, 2)) * smoothstep(0.008, 0.026, ax) * smoothstep(0.112, 0.088, ax);
                upper -= 0.0024 * ridge * smoothstep(0.015, 0.050, z);
            }
            // Refined anatomical chest contour: gentle teardrop volume, sternal valley, and crisp under-bust fold.
            if (z > 0.01 && y > 1.18 && y < 1.35 && ax < 0.13) {
                const lower = ball(ax, y, z, 0.052, 1.246, 0.068, 0.058, 0.050, 0.052);
                const slopeUp = ball(ax, y, z, 0.046, 1.294, 0.044, 0.056, 0.058, 0.044);
                upper = melt(upper, melt(lower, slopeUp, 0.032), 0.026);
                // Soft sternal groove between left and right chest.
                const sternum = Math.exp(-Math.pow(ax / 0.012, 2)) * smoothstep(1.19, 1.23, y) * smoothstep(1.34, 1.29, y);
                upper += 0.0038 * sternum * smoothstep(0.035, 0.075, z);
                // Gentle inframammary (under-bust) crease defining the chest over the ribcage.
                const foldY = 1.208 + 0.16 * Math.pow((ax - 0.046) / 0.046, 2) * 0.038;
                const fold = Math.exp(-Math.pow((y - foldY) / 0.009, 2)) * smoothstep(0.010, 0.028, ax) * smoothstep(0.106, 0.078, ax);
                upper += 0.0030 * fold * smoothstep(0.040, 0.085, z);
            }
            // Subtle scapulae (shoulder blades) on the upper back.
            if (z < -0.02 && y > 1.21 && y < 1.36) {
                const sx = (ax - 0.056) / 0.030;
                const sy = (y - 1.285) / 0.050;
                upper -= 0.0026 * Math.exp(-(sx * sx + sy * sy)) * smoothstep(-0.020, -0.055, z);
            }
            // Soft navel dimple (belly button).
            if (z > 0.04 && y > 1.01 && y < 1.09 && ax < 0.024) {
                const nx = x / 0.0068;
                const ny = (y - 1.050) / 0.0085;
                upper += 0.0026 * Math.exp(-(nx * nx + ny * ny));
            }
            // Gentle gluteal volume behind the pelvis (smoothly blending into the back of the thighs).
            if (z < -0.01 && y > 0.82 && y < 0.99) {
                upper = melt(upper, ball(ax, y, z, 0.058, 0.905, -0.034, 0.068, 0.064, 0.054), 0.026);
            }
        }

        // Melt upper body and legs continuously — ZERO seam between torso and thighs!
        return melt(upper, leg, 0.020);
    };

    return { field, midX, midZ, ankleY, ankleZ };
}

/** Attach bare hands using the exact hand geometry from `models/hands.ts` (before `settle()`). */
export async function attachBareHands(rig: Rig, glove: Glove, to: Sculpt): Promise<void> {
    const p = new Vector3();
    for (const side of [0, 1]) {
        const s = side === 0 ? 1 : -1;
        const tag = side === 0 ? "_l" : "_r";
        const bones: number[] = [];
        for (const f of FINGERS) {
            for (let k = 1; k < 4; k++) {
                bones.push(rig.id.get(`${f}_0${k}${tag}`)!);
            }
        }
        bones.push(rig.id.get("hand" + tag)!, rig.id.get("lowerarm" + tag)!);
        const wrist = rig.bones.get("hand" + tag)!.getWorldPosition(new Vector3());
        const down = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -s * ARMS_DOWN * Math.PI / 180);
        const back = down.clone().invert();
        const own: Stamp = {
            position: glove.skin.position.slice(),
            normal: glove.skin.normal.slice(),
            uv: glove.skin.uv.slice(),
            index: glove.skin.index.slice(),
        };
        for (let i = 0; i < own.position.length; i += 3) {
            p.fromArray(own.position, i);
            p.x *= s;
            p.applyQuaternion(down).add(wrist).toArray(own.position, i);
            p.fromArray(own.normal, i);
            p.x *= s;
            p.applyQuaternion(down).toArray(own.normal, i);
        }
        if (s < 0) {
            for (let i = 0; i < own.index.length; i += 3) {
                const k = own.index[i + 1];
                own.index[i + 1] = own.index[i + 2];
                own.index[i + 2] = k;
            }
        }
        attach(
            to,
            own,
            FLESH,
            (x, y, z, _u, _v, load: Load) => {
                p.set(x, y, z).sub(wrist).applyQuaternion(back);
                for (const [b, share] of glove.loads(p.x * s, p.y, p.z)) {
                    load.add(bones[b], share);
                }
            },
            (v) => {
                v.a = tone(SKIN);
                v.u = -1;
                v.v = -1;
            },
        );
        await task.wait();
    }
}

export async function buildBareBody(rig: Rig, fig: Figure, glove: Glove, to: Sculpt): Promise<void> {
    const carry = flesh(rig, fig);
    const body = fullBodyField(fig);
    const id = (n: string): number => rig.id.get(n)!;
    const pelvis = id("pelvis");
    const hipAt = fig.bone(1, 0.905);
    const legBones = [
        [id("thigh_l"), id("calf_l"), id("knee_l_0"), id("knee_l_1"), id("foot_l"), id("ball_l")],
        [id("thigh_r"), id("calf_r"), id("knee_r_0"), id("knee_r_1"), id("foot_r"), id("ball_r")],
    ];

    /** Continuous bone-weight blending across arms, torso, pelvis, thighs, knees, calves and feet. */
    const bodyHang: Hang = (x, y, z, _u, _v, load) => {
        // Above hip zone (or out on the arms): pure `flesh()` weights.
        const { gap } = fig.arm(x, y, z);
        const onArm = smoothstep(0.015, -0.010, gap - fig.core(x, y, z)) * smoothstep(0.84, 0.95, y);
        const upperShare = Math.max(onArm, smoothstep(0.86, 0.97, y));

        if (upperShare > 0.999) {
            carry(x, y, z, (b, s) => load.add(b, s));
            return;
        }
        if (upperShare > 0.001) {
            carry(x, y, z, (b, s) => load.add(b, s * upperShare));
        }

        const lowerShare = 1 - upperShare;
        const back = z - hipAt.z;
        const hipLine = 0.868 + clamp(0.40 * back, -0.045, 0.035);
        const thigh = smoothstep(hipLine + 0.055, hipLine - 0.055, y);

        const behind = z - body.midZ(y);
        const kneeLine = KNEE + 0.004 + clamp(0.40 * behind, -0.016, 0.022);
        const down = clamp((kneeLine + 0.062 - y) / 0.124, 0, 1);
        const calf = smoothstep(0.44, 1, down);
        const upper = 1 - smoothstep(0, 0.56, down);
        const knee = Math.max(0, 1 - calf - upper);

        const far = (y - 0.508) / 0.053;
        const hollow = smoothstep(-0.004, -0.040, behind) * smoothstep(0.02, 0.98, Math.exp(-far * far));
        const rest = 1 - hollow;

        const footShare = smoothstep(body.ankleY + 0.035, body.ankleY - 0.015, y);
        const ballShare = smoothstep(body.ankleZ + 0.055, body.ankleZ + 0.095, z);

        const seam = mix(0.0015, 0.034, smoothstep(CROTCH - 0.006, 0.915, y));
        const left = smoothstep(-seam, seam, x);

        load.add(pelvis, lowerShare * (1 - thigh));
        for (const [side, share] of [[0, left], [1, 1 - left]]) {
            const s = lowerShare * thigh * share;
            const b = legBones[side];
            const legRest = s * (1 - footShare);
            load.add(b[0], legRest * upper * rest);
            load.add(b[1], legRest * calf * rest);
            load.add(b[2], legRest * knee * rest);
            load.add(b[3], legRest * hollow);
            load.add(b[4], s * footShare * (1 - ballShare));
            load.add(b[5], s * footShare * ballShare);
        }
    };

    // ONE seamless mesh from soles (y = -0.008) to top of neck (y = 1.482).
    const whole = await carve(
        body.field,
        new Vector3(-0.46, -0.008, -0.14),
        new Vector3(0.46, 1.482, 0.18),
        0.0092,
    );
    await task.wait();

    const warmTint = new Color(0.92, 0.76, 0.72);
    attach(
        to,
        sheets(whole, (n) => (n.z > 0 ? 2 : 3), (x, y) => [x, y]),
        FLESH,
        bodyHang,
        (p) => {
            const ax = Math.abs(p.x);
            // Soft anatomical shadow tone (tasteful mannequin landmarks, no explicit detail).
            const neck = smoothstep(1.415, 1.430, p.y) * smoothstep(0.070, 0.050, ax) * smoothstep(-0.026, -0.006, p.z);
            let shade = mix(0.5, 0.12, neck);

            let tint = 0;
            // Collarbone hollows (front upper chest).
            if (p.z > 0.01 && p.y > 1.335 && p.y < 1.395 && ax < 0.095) {
                const clY = 1.362 + 0.18 * ax;
                tint = Math.max(tint, 0.62 * Math.exp(-Math.pow((p.y - clY + 0.009) / 0.009, 2)) * smoothstep(0.008, 0.026, ax));
            }
            // Under-bust (inframammary) shadow & sternal groove for clear 3D chest readability.
            if (p.z > 0.03 && p.y > 1.185 && p.y < 1.32 && ax < 0.108) {
                const foldY = 1.208 + 0.16 * Math.pow((ax - 0.046) / 0.046, 2) * 0.038;
                const underBust = Math.exp(-Math.pow((p.y - foldY) / 0.011, 2)) * smoothstep(0.008, 0.026, ax) * smoothstep(0.106, 0.074, ax);
                tint = Math.max(tint, 0.72 * underBust);
                const centerGroove = Math.exp(-Math.pow(ax / 0.010, 2)) * smoothstep(1.20, 1.24, p.y) * smoothstep(1.32, 1.27, p.y);
                tint = Math.max(tint, 0.45 * centerGroove);
            }
            // Subtle sternal / abdominal centerline & navel shadow.
            if (p.z > 0.04 && p.y > 1.02 && p.y < 1.32 && ax < 0.020) {
                tint = Math.max(tint, 0.25 * Math.exp(-Math.pow(ax / 0.007, 2)) * smoothstep(1.02, 1.08, p.y) * smoothstep(1.32, 1.24, p.y));
                tint = Math.max(tint, 0.65 * Math.exp(-Math.pow(ax / 0.006, 2) - Math.pow((p.y - 1.050) / 0.008, 2)));
            }
            // Subtle spine furrow on the back.
            if (p.z < -0.02 && p.y > 0.94 && p.y < 1.36 && ax < 0.024) {
                tint = Math.max(tint, 0.42 * Math.exp(-Math.pow(ax / 0.010, 2)) * smoothstep(0.94, 1.02, p.y) * smoothstep(1.36, 1.26, p.y));
            }
            // Subtle soft hip/inguinal crease hint (keeps silhouette readable without explicit detail).
            if (p.z > 0.02 && p.y > 0.855 && p.y < 0.965 && ax > 0.025 && ax < 0.105) {
                const lineY = 0.865 + (ax - 0.020) * 1.15;
                tint = Math.max(tint, 0.28 * Math.exp(-Math.pow((p.y - lineY) / 0.008, 2)));
            }

            if (tint > 0) {
                p.r *= mix(1, warmTint.r, tint);
                p.g *= mix(1, warmTint.g, tint);
                p.b *= mix(1, warmTint.b, tint);
                shade = mix(shade, 0.34, tint * 0.65);
            }
            p.a = tone(SKIN, shade);
            p.u = -1;
            p.v = -1;
        },
    );
    await task.wait();

    // Bare hands with all 5 fingers matching the rig pose.
    await attachBareHands(rig, glove, to);
}

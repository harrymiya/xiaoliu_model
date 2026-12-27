import { Color, Vector3 } from "three";
import { task } from "clay";
import { CLOTH, SKIN, tone } from "../src/player/toon";
import { Figure, flesh } from "./figure";
import { Field, carve, melt, slope } from "./form";
import { buildHands, CUFF } from "./hands";
import { bottom, buildHarness } from "./harness";
import { FLESH, Hang, attach, plain, quick } from "./kit";
import { Rig } from "./rig";
import { Sculpt, mix, smoothstep } from "./sculpt";
import { cut, hem, sheets } from "./seams";

/**
 * Her upper body: bare arms, shoulders, neck and midriff, the black top over them, the harness on that, and her gloves.
 * Top and skin are carved from the same shape a few millimetres apart and hang on the same bones, so that neither can come through the other.
 */

const TOP = new Color(0xeef0f5);
/** Sheets of the drawing in `src/player/paint/torso.ts`: front and back of the top, front and back of her skin. */
const TOP_FRONT = 0, TOP_BACK = 1, SKIN_FRONT = 2, SKIN_BACK = 3;

/** Where the armholes lie: widened outward so the top cleanly covers both shoulders (no bare shoulders). */
const ARMHOLE = [[1.255, 0.1380], [1.280, 0.1460], [1.310, 0.1520], [1.340, 0.1560], [1.375, 0.1520], [1.400, 0.1420], [1.418, 0.1300]];
const reach = quick(ARMHOLE, 1);
/** Metres to the edge of the nearer armhole, below 0 inside it. */
function armhole(x: number, y: number, z: number): number {
    const down = Math.min(0, y - 1.340) / 0.078, along = (z + 0.036) / 0.062, ax = Math.abs(x);
    const edge = -melt(ax - reach(y), (1 - Math.sqrt(down * down + along * along)) * 0.062, 0.016);
    return Math.min(edge, 0.158 - ax);
}
/** The edge of the collar, higher at the back. */
function collar(z: number): number { return 1.436 + (0.030 - z) * 0.20; }

/** Metres from her skin to the outside of the top. */
const PROUD = 0.0022;
/** The outside of the top: clean flat chest contour matching `figure.ts`. */
export function clothOf(fig: Figure): Field {
    return (x, y, z) => {
        // The belt draws it in.
        const over = (y - bottom(z) - 0.034) / 0.012, yy = y - 0.013 * Math.exp(-over * over);
        return fig.body(x, yy, z) - PROUD - 0.0018 * smoothstep(1.408, 1.428, y);
    };
}

export async function buildTorso(rig: Rig, fig: Figure, to: Sculpt): Promise<void> {
    const carry = flesh(rig, fig), hang: Hang = (x, y, z, _u, _v, load) => { carry(x, y, z, (b, s) => load.add(b, s)); };
    const flat = (x: number, y: number): number[] => [x, y], cloth = clothOf(fig);

    /* ---------- her skin, as far as it shows ---------- */
    const wrist = fig.shoulder.distanceTo(fig.elbow) + fig.elbow.distanceTo(fig.wrist), out = new Vector3();
    /** How far skin that is covered lies below its true place, so that no fold of the cloth lets it through. */
    const sunk = (x: number, y: number, z: number): number => 0.003 * smoothstep(0.010, 0.020, armhole(x, y, z)) * smoothstep(1.225, 1.245, y) * smoothstep(0, 0.010, collar(z) - y);
    /** Skin hangs on the same bones as the cloth right over it. */
    const under: Hang = (x, y, z, _u, _v, load) => { slope(fig.body, x, y, z, out).multiplyScalar(PROUD + sunk(x, y, z)); carry(x + out.x, y + out.y, z + out.z, (b, s) => load.add(b, s)); };
    /** A box of her skin meshed at `cell` metres, without what the top and the gloves hide. */
    const patch = async (lo: number[], hi: number[], cell: number): Promise<void> => {
        const whole = await carve(fig.body, new Vector3().fromArray(lo), new Vector3().fromArray(hi), cell);
        const bare = cut(whole, (x, y, z) => {
            const arm = fig.arm(x, y, z), glove = arm.gap < 0.010 ? wrist - CUFF + 0.010 - arm.down : 1;
            // It goes on under the cloth, furthest below the arm, where the two part when she reaches forward.
            const lap = mix(0.0075, 0.030, smoothstep(1.330, 1.300, y) * smoothstep(1.225, 1.245, y));
            return Math.min(glove, Math.max(lap - armhole(x, y, z), bottom(z) + 0.012 - y, y - collar(z) + 0.012));
        }).left;
        for (let i = 0; i < bare.position.length; i += 3) {
            const [x, y, z] = bare.position.slice(i, i + 3), by = sunk(x, y, z);
            for (let k = 0; k < 3; k++) { bare.position[i + k] -= bare.normal[i + k] * by; }
        }
        await task.wait();
        attach(to, sheets(bare, (n) => n.z > 0 ? SKIN_FRONT : SKIN_BACK, flat), FLESH, under, (p) => {
            // Her chin keeps the light off the front of her neck.
            const neck = smoothstep(1.415, 1.430, p.y) * smoothstep(0.070, 0.050, Math.abs(p.x)) * smoothstep(-0.026, -0.006, p.z);
            p.a = tone(SKIN, mix(0.5, 0.12, neck));
        });
        await task.wait();
    };
    // Shoulders and neck, her waist, and the arms the coat always hides.
    await patch([-0.30, 1.155, -0.10], [0.30, 1.478, 0.06], 0.0072);
    await patch([-0.15, 0.972, -0.11], [0.15, 1.187, 0.15], 0.0094);
    for (const side of [1, -1]) { await patch([side > 0 ? 0.19 : -0.42, 0.895, -0.10], [side > 0 ? 0.42 : -0.19, 1.165, 0.03], 0.0130); }

    /* ---------- the top (extended cleanly to the belt, white shirt color) ---------- */
    const { left, edges } = cut(await carve(cloth, new Vector3(-0.165, 0.975, -0.13), new Vector3(0.165, 1.462, 0.16), 0.0090), (x, y, z) => Math.min(armhole(x, y, z), y - 0.985, collar(z) - y));
    await task.wait();
    attach(to, sheets(left, (n) => n.z > 0 ? TOP_FRONT : TOP_BACK, flat), TOP, hang, (p) => { p.a = tone(CLOTH); });
    for (const edge of edges) { attach(to, hem(edge, 0.0015, 0.006, 5), TOP, hang, plain(CLOTH)); }
    await task.wait();

    await buildHarness(to, cloth, carry);
    await buildHands(rig, to);
}

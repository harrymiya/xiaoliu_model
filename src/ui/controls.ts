import "./controls.css";
import { CharacterDirector, ExpressionPreset } from "../director";

export type ControlsHandle = { sync: () => void; dispose: () => void };

function setClass(el: HTMLElement, name: string, on: boolean): void {
    if (on) { el.classList.add(name); } else { el.classList.remove(name); }
}

export function mountControls(director: CharacterDirector): ControlsHandle {
    const root = document.createElement("div");
    root.className = "stage-controls";

    const actionRow = document.createElement("div");
    actionRow.className = "stage-row";
    const prevBtn = document.createElement("button");
    prevBtn.className = "stage-chip";
    prevBtn.textContent = "‹";
    const actionLabel = document.createElement("button");
    actionLabel.className = "stage-chip active";
    actionLabel.textContent = director.currentAction;
    const nextBtn = document.createElement("button");
    nextBtn.className = "stage-chip";
    nextBtn.textContent = "›";

    const cycleAction = (delta: number): void => {
        const list = director.clipNames;
        if (list.length === 0) { return; }
        const idx = list.indexOf(director.currentAction);
        const next = list[(idx + delta + list.length) % list.length];
        director.setAction(next);
    };
    prevBtn.addEventListener("click", (): void => { cycleAction(-1); });
    nextBtn.addEventListener("click", (): void => { cycleAction(1); });
    actionLabel.addEventListener("click", (): void => { cycleAction(1); });
    actionRow.appendChild(prevBtn);
    actionRow.appendChild(actionLabel);
    actionRow.appendChild(nextBtn);

    const exprRow = document.createElement("div");
    exprRow.className = "stage-row";
    const exprButtons = new Map<ExpressionPreset, HTMLElement>();
    const exprLabels: [ExpressionPreset, string][] = [
        ["neutral", "Neutral"],
        ["smile", "Smile"],
        ["sleep", "Closed"],
    ];
    for (const [preset, label] of exprLabels) {
        const btn = document.createElement("button");
        btn.className = "stage-chip";
        btn.textContent = label;
        btn.addEventListener("click", (): void => { director.setExpression(preset); });
        exprButtons.set(preset, btn);
        exprRow.appendChild(btn);
    }
    const blinkBtn = document.createElement("button");
    blinkBtn.className = "stage-chip";
    blinkBtn.textContent = "Blink";
    blinkBtn.addEventListener("click", (): void => { director.blink(); });
    exprRow.appendChild(blinkBtn);

    const partRow = document.createElement("div");
    partRow.className = "stage-row";
    const partButtons = new Map<string, HTMLElement>();
    const toggleable = director.partNames.filter((n: string): boolean => n !== "Face");
    for (const name of toggleable) {
        const btn = document.createElement("button");
        btn.className = "stage-chip";
        btn.textContent = name;
        btn.addEventListener("click", (): void => {
            director.setPartVisible(name, !director.isPartVisible(name));
        });
        partButtons.set(name, btn);
        partRow.appendChild(btn);
    }

    root.appendChild(actionRow);
    root.appendChild(exprRow);
    root.appendChild(partRow);
    document.body.appendChild(root);

    const sync = (): void => {
        actionLabel.textContent = director.currentAction;
        for (const [preset, btn] of exprButtons.entries()) {
            setClass(btn, "active", director.currentExpression === preset);
        }
        for (const [name, btn] of partButtons.entries()) {
            const on = director.isPartVisible(name);
            setClass(btn, "muted", !on);
            setClass(btn, "active", on);
        }
    };
    sync();

    return {
        sync,
        dispose: (): void => { root.remove(); },
    };
}

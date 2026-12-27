import { XiaoLiuAction, XiaoLiuDirector, XiaoLiuExpression, XiaoLiuViseme } from "../player/xiaoLiuMotion";
import "./controls.css";

export function mountXiaoLiuControls(director: XiaoLiuDirector): { sync: () => void } {
    const root = document.createElement("div");
    root.className = "stage-controls";

    const actionRow = document.createElement("div");
    actionRow.className = "stage-row";
    const actionButtons = new Map<XiaoLiuAction, HTMLElement>();

    for (const item of director.actions) {
        const btn = document.createElement("button");
        btn.className = "stage-chip";
        btn.textContent = item.label;
        btn.addEventListener("click", (): void => {
            director.setAction(item.id);
        });
        actionButtons.set(item.id, btn);
        actionRow.appendChild(btn);
    }

    const exprRow = document.createElement("div");
    exprRow.className = "stage-row";
    const exprButtons = new Map<XiaoLiuExpression, HTMLElement>();
    const exprItems: { id: XiaoLiuExpression; label: string }[] = [
        { id: "neutral", label: "Neutral" },
        { id: "smile", label: "Smile" },
        { id: "surprised", label: "Wow" },
    ];
    for (const item of exprItems) {
        const btn = document.createElement("button");
        btn.className = "stage-chip";
        btn.textContent = item.label;
        btn.addEventListener("click", (): void => {
            director.setExpression(item.id);
        });
        exprButtons.set(item.id, btn);
        exprRow.appendChild(btn);
    }
    const blinkBtn = document.createElement("button");
    blinkBtn.className = "stage-chip";
    blinkBtn.textContent = "Blink";
    blinkBtn.addEventListener("click", (): void => {
        director.blink();
    });
    exprRow.appendChild(blinkBtn);

    const visemeRow = document.createElement("div");
    visemeRow.className = "stage-row";
    const visemes: { id: XiaoLiuViseme | undefined; label: string }[] = [
        { id: undefined, label: "Auto" },
        { id: "a", label: "A" },
        { id: "o", label: "O" },
        { id: "e", label: "E" },
        { id: "i", label: "I" },
        { id: "u", label: "U" },
        { id: "m", label: "M" },
    ];
    for (const v of visemes) {
        const btn = document.createElement("button");
        btn.className = "stage-chip";
        btn.textContent = v.label;
        btn.addEventListener("click", (): void => {
            director.setViseme(v.id);
        });
        visemeRow.appendChild(btn);
    }

    root.appendChild(actionRow);
    root.appendChild(exprRow);
    root.appendChild(visemeRow);
    document.body.appendChild(root);

    const sync = (): void => {
        for (const [id, btn] of actionButtons.entries()) {
            if (director.currentAction === id) {
                btn.classList.add("active");
            } else {
                btn.classList.remove("active");
            }
        }
        for (const [id, btn] of exprButtons.entries()) {
            if (director.currentExpression === id) {
                btn.classList.add("active");
            } else {
                btn.classList.remove("active");
            }
        }
    };
    sync();
    return { sync };
}

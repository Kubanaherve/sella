import { useLayoutEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/motion";

type Leaving = { node: HTMLElement; dir: "next" | "back"; fromHeight: number; top: number; height: number };

/**
 * The movement shared by every step card: when the step changes, a still
 * picture of the old step slides out to one side while the new step slides in
 * from the other, and the card eases to its new height.
 *
 * `rank` says where a step sits in its flow: a higher rank slides in from the
 * right (forward), a lower one from the left (back).
 */
export function useSlideSteps(stepKey: string | number, rank: number, bodyClass = "sf-body") {
  const prevKey = useRef(stepKey);
  const prevRank = useRef(rank);
  const [dir, setDir] = useState<"next" | "back">("next");
  const bodyRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const ghostHostRef = useRef<HTMLDivElement>(null);
  const leaving = useRef<Leaving | null>(null);

  if (prevKey.current !== stepKey) {
    const d = rank >= prevRank.current ? "next" : "back";
    setDir(d);
    // The DOM still shows the old step during this render: copy it now.
    if (bodyRef.current && cardRef.current && !prefersReducedMotion()) {
      leaving.current = {
        node: bodyRef.current.cloneNode(true) as HTMLElement,
        dir: d,
        fromHeight: cardRef.current.offsetHeight,
        top: bodyRef.current.offsetTop,
        height: bodyRef.current.offsetHeight,
      };
      leaving.current.node.dataset.scroll = String(bodyRef.current.scrollTop);
    }
    prevKey.current = stepKey;
    prevRank.current = rank;
  }

  useLayoutEffect(() => {
    const out = leaving.current;
    leaving.current = null;
    const host = ghostHostRef.current;
    const card = cardRef.current;
    if (!out || !host || !card) return;
    const ghost = out.node;
    ghost.removeAttribute("id");
    ghost.setAttribute("aria-hidden", "true");
    ghost.setAttribute("inert", "");
    // A picture only: its boxes can never be typed in or block a form.
    ghost.querySelectorAll("input, select, textarea, button, a").forEach((el) => {
      (el as HTMLInputElement).disabled = true;
      el.removeAttribute("required");
      el.removeAttribute("id");
      el.removeAttribute("name");
      el.removeAttribute("href");
    });
    ghost.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    ghost.className = `${bodyClass} sf-ghost ${out.dir === "next" ? "sf-out-left" : "sf-out-right"}`;
    ghost.style.top = `${out.top}px`;
    ghost.style.height = `${out.height}px`;
    host.replaceChildren(ghost);
    ghost.scrollTop = Number(ghost.dataset.scroll || 0);
    const toHeight = card.offsetHeight;
    const grow =
      Math.abs(toHeight - out.fromHeight) > 2 && typeof card.animate === "function"
        ? card.animate([{ height: `${out.fromHeight}px` }, { height: `${toHeight}px` }], {
            duration: 320,
            easing: "cubic-bezier(0.32, 0.72, 0, 1)",
          })
        : null;
    const t = window.setTimeout(() => host.replaceChildren(), 300);
    return () => {
      window.clearTimeout(t);
      grow?.cancel();
      host.replaceChildren();
    };
    // bodyClass is fixed per card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  return { dir, bodyRef, cardRef, ghostHostRef };
}

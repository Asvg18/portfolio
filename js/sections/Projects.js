import { $, $$, offsetWithin } from "../core/dom.js";
import { prefersReducedMotion } from "../core/motion.js";
import { CommentPin } from "../components/CommentPin.js";

const GLIDE_MS = 1180;
const PRESS_MS = 160;
const CUE_MS = 2600;
const REST_MS = 1400;
const LOOP_REST_MS = 6000;
const RISE_SECONDS = 0.7;
const IDLE_MS = { pointer: 4500, touch: 2200 };
const HINT = { pointer: "Click to see more", touch: "Tap to see more" };

export class Projects {
  #list;
  #cursor;
  #cards;
  #pins;
  #hints;
  #arrived = new Set();
  #target = null;
  #hovered = null;
  #visible = false;
  #timer = 0;
  #stop = 0;
  #hover = matchMedia("(hover: hover) and (pointer: fine)");

  constructor(section, canvas) {
    this.#list = $(".pj-list", section);
    this.#cursor = $("#pjCursor", section);
    this.#cards = $$(".pj", section);
    this.#hints = $$(".pj-hint-text", section);
    this.#pins = $$(".pj-comment", section).map((element) => new CommentPin(element, {
      onOpen: (opened) => this.#closePins((pin) => pin !== opened),
    }));

    this.#labelHints();
    this.#hover.addEventListener("change", () => this.#labelHints());
    document.addEventListener("pointerdown", (event) => this.#closePins((pin) => !pin.contains(event.target)));
    this.#cards.forEach((card) => {
      card.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") this.#onHover(card);
      });
      card.addEventListener("pointerleave", (event) => {
        if (event.pointerType === "mouse") this.#onLeave(card);
      });
    });
    this.#list.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse") this.#rest();
    });
    new IntersectionObserver(([entry]) => {
      this.#visible = entry.isIntersecting;
      if (this.#visible) this.#schedule(this.#idle);
      else this.#halt();
    }, { threshold: 0.3 }).observe(this.#list);
    canvas.addEventListener("reveal", ({ detail }) => this.#onReveal(detail));
    canvas.addEventListener("reset", ({ detail }) => {
      if (detail.section === section) this.#reset();
    });
    window.addEventListener("resize", () => {
      if (this.#target) this.#place(this.#target, true);
    });
  }

  get #idle() {
    return this.#hover.matches ? IDLE_MS.pointer : IDLE_MS.touch;
  }

  get #viewerOpen() {
    return document.documentElement.classList.contains("sv-open");
  }

  #labelHints() {
    const text = this.#hover.matches ? HINT.pointer : HINT.touch;
    this.#hints.forEach((hint) => {
      hint.textContent = text;
    });
  }

  #onReveal({ block, delay }) {
    if (!this.#cards.includes(block)) return;
    setTimeout(() => {
      if (!block.classList.contains("is-in")) return;
      this.#arrived.add(block);
      if (this.#arrived.size === this.#cards.length) this.#schedule(this.#idle);
    }, (delay + RISE_SECONDS) * 1000);
  }

  #onHover(card) {
    this.#hovered = card;
    this.#halt();
    if (this.#arrived.size) this.#visit(card);
  }

  #onLeave(card) {
    if (this.#hovered !== card) return;
    this.#hovered = null;
    this.#halt();
    this.#cue(null);
    this.#schedule(this.#idle);
  }

  #rest() {
    this.#halt();
    this.#cue(null);
    this.#schedule(this.#idle * 2);
  }

  #reset() {
    this.#halt();
    this.#arrived.clear();
    this.#target = null;
    this.#stop = 0;
    this.#cue(null);
    this.#cursor.classList.remove("is-on", "is-parked", "is-pressing");
    this.#closePins();
  }

  #closePins(shouldClose = () => true) {
    this.#pins.filter(shouldClose).forEach((pin) => pin.toggle(false));
  }

  #halt() {
    clearTimeout(this.#timer);
    this.#cursor.classList.remove("is-pressing");
  }

  #schedule(delay) {
    clearTimeout(this.#timer);
    if (!this.#visible || prefersReducedMotion() || this.#arrived.size < this.#cards.length) return;
    this.#timer = setTimeout(() => this.#tour(), delay);
  }

  #tour() {
    if (this.#hovered || this.#viewerOpen) {
      this.#schedule(this.#idle);
      return;
    }
    const card = this.#cards[this.#stop];
    this.#stop = (this.#stop + 1) % this.#cards.length;
    this.#visit(card, () => {
      this.#timer = setTimeout(() => {
        this.#cue(null);
        this.#schedule(this.#stop === 0 ? LOOP_REST_MS : REST_MS);
      }, CUE_MS);
    });
  }

  #visit(card, then = () => {}) {
    const reduced = prefersReducedMotion();
    const glide = this.#target !== card && !reduced;
    if (!this.#cursor.classList.contains("is-on") || reduced) {
      const point = this.#restPoint(card);
      this.#cursor.classList.add("is-instant");
      this.#setPosition(point.x + 140, point.y + 90);
      this.#cursor.getBoundingClientRect();
      this.#cursor.classList.add("is-on");
    }
    this.#target = card;
    this.#cue(null);
    this.#cursor.classList.remove("is-parked", "is-pressing");
    requestAnimationFrame(() => {
      this.#place(card, reduced);
      this.#timer = setTimeout(() => {
        this.#cursor.classList.add("is-pressing");
        this.#timer = setTimeout(() => {
          this.#cursor.classList.remove("is-pressing");
          this.#cursor.classList.add("is-parked");
          this.#cue(card);
          then();
        }, PRESS_MS);
      }, glide ? GLIDE_MS : 0);
    });
  }

  #cue(card) {
    this.#cards.forEach((candidate) => candidate.classList.toggle("is-cued", candidate === card));
  }

  #restPoint(card) {
    const hint = $(".pj-hint", card);
    const tip = hint.offsetWidth * 0.86;
    const reach = Math.min(tip, $(".pj-shot", card).offsetWidth * 0.4);
    const offset = offsetWithin(hint, this.#list);
    return { x: offset.x + reach, y: offset.y + hint.offsetHeight * (reach < tip ? 0.95 : 0.25) };
  }

  #place(card, instant) {
    const point = this.#restPoint(card);
    this.#cursor.classList.toggle("is-instant", Boolean(instant));
    this.#setPosition(point.x, point.y);
  }

  #setPosition(x, y) {
    this.#cursor.style.setProperty("--x", `${x.toFixed(1)}px`);
    this.#cursor.style.setProperty("--y", `${y.toFixed(1)}px`);
  }
}

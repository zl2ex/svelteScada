import { describe, expect, it } from "vitest";
import type { ElementRecord } from "$lib/elements/elementTypes";
import {
  applyDrag,
  applyResize,
  applyRotate,
  captureBoxChanges,
  formatLength,
  parseLength,
  readBox,
  readUnits,
  unitOf,
  type MoveableElement,
} from "./moveableGeometry";

const element = {} as MoveableElement;

function record(overrides: Partial<ElementRecord> = {}): ElementRecord {
  return {
    id: "element",
    parentId: null,
    sortIndex: 0,
    kind: "html",
    tag: "div",
    baseComponent: null,
    referencedComponentId: null,
    name: "element",
    text: null,
    attributes: {},
    properties: {},
    style: {},
    styleClass: [],
    bindings: null,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  } as ElementRecord;
}

describe("moveableGeometry units", () => {
  it("reads authored units with fallbacks", () => {
    expect(unitOf("50%", "")).toBe("%");
    expect(unitOf("12px", "")).toBe("px");
    expect(unitOf("auto", "px")).toBe("px");
    expect(unitOf("", "px")).toBe("px");
  });

  it("formats and parses unitless and pixel lengths", () => {
    expect(formatLength(12.34567, "", "x", element)).toBe("12.3457");
    expect(formatLength(12, "px", "y", element)).toBe("12px");
    expect(parseLength("12px", "x", element)).toBe(12);
    expect(parseLength(12, "y", element)).toBe(12);
  });
});

describe("moveableGeometry boxes", () => {
  it("reads HTML boxes from element style", () => {
    const html = record({
      style: {
        left: "10px",
        top: "20px",
        width: "100px",
        height: "50px",
        rotate: "15deg",
        "transform-origin": "25% 75%",
      },
    });

    expect(readBox(html, element)).toEqual({
      x: 10,
      y: 20,
      w: 100,
      h: 50,
      rotate: 15,
      ox: 25,
      oy: 37.5,
    });
    expect(readUnits(html)).toEqual({
      x: "px",
      y: "px",
      w: "px",
      h: "px",
      ox: "%",
      oy: "%",
    });
  });

  it("reads SVG rect boxes from attributes and style", () => {
    const rect = record({
      kind: "svg",
      tag: "rect",
      attributes: { x: "10", y: "20" },
      style: { width: "100px", height: "50px" },
    });

    expect(readBox(rect, element)).toMatchObject({ x: 10, y: 20, w: 100, h: 50 });
    expect(readUnits(rect)).toMatchObject({ x: "", y: "" });
  });

  it("reads SVG center boxes from cx/cy and radii", () => {
    const circle = record({
      kind: "svg",
      tag: "circle",
      attributes: { cx: "50", cy: "60", r: "10" },
    });

    expect(readBox(circle, element)).toMatchObject({ x: 40, y: 50, w: 20, h: 20 });
    expect(readUnits(circle)).toMatchObject({ x: "", y: "" });
  });
});

describe("moveableGeometry changes", () => {
  it("captures HTML drag changes from start and current boxes", () => {
    const html = record({
      style: { position: "absolute", left: "10px", top: "20px" },
    });
    const start = readBox(html, element);
    const current = applyDrag(start, [5, 7], element);

    expect(captureBoxChanges(html, start, current, readUnits(html), element)).toEqual({
      style: { left: "15px", top: "27px" },
    });
  });

  it("uses cumulative drag distance from the start box", () => {
    const html = record({ style: { position: "absolute", left: "10px", top: "20px" } });
    const start = readBox(html, element);
    const first = applyDrag(start, [5, 7], element);
    const second = applyDrag(start, [12, 18], element);

    expect(first).toMatchObject({ x: 15, y: 27 });
    expect(second).toMatchObject({ x: 22, y: 38 });
  });

  it("uses moveable content-space drag and resize deltas directly", () => {
    const html = record({
      style: { position: "absolute", left: "10px", top: "20px", width: "100px", height: "50px" },
    });
    const start = readBox(html, element);
    const dragged = applyDrag(start, [10, 20], element, 2);
    const resized = applyResize(start, start, [10, 20], [10, 20], element, 2);

    expect(dragged).toMatchObject({ x: 20, y: 40 });
    expect(resized).toMatchObject({ x: 20, y: 40, w: 110, h: 70 });
  });

  it("adds resize size distance to the start box", () => {
    const html = record({
      style: { position: "absolute", left: "10px", top: "20px", width: "100px", height: "50px" },
    });
    const start = readBox(html, element);
    const resized = applyResize(start, start, [50, 20], [0, 0], element, 0.5);

    expect(resized).toMatchObject({ w: 150, h: 70 });
  });

  it("writes only the moving edge for east and south resizes", () => {
    const html = record({
      style: { position: "absolute", left: "100px", top: "100px", width: "100px", height: "50px" },
    });
    const start = readBox(html, element);
    const east = applyResize(start, start, [10, 0], [0, 0], element);
    const south = applyResize(start, start, [0, 10], [0, 0], element);

    expect(captureBoxChanges(html, start, east, readUnits(html), element)).toEqual({
      style: { width: "110px" },
    });
    expect(captureBoxChanges(html, start, south, readUnits(html), element)).toEqual({
      style: { height: "60px" },
    });
  });

  it("keeps the anchored edge when resizing from the west and north", () => {
    const html = record({
      style: { position: "absolute", left: "100px", top: "100px", width: "100px", height: "50px" },
    });
    const start = readBox(html, element);
    const west = applyResize(start, start, [-10, 0], [-10, 0], element);
    const north = applyResize(start, start, [0, -10], [0, -10], element);

    expect(captureBoxChanges(html, start, west, readUnits(html), element)).toEqual({
      style: { left: "90px", width: "110px" },
    });
    expect(captureBoxChanges(html, start, north, readUnits(html), element)).toEqual({
      style: { top: "90px", height: "60px" },
    });
  });

  it("only resizes non-positioned html elements", () => {
    const html = record({
      style: { left: "100px", top: "100px", width: "100px", height: "50px" },
    });
    const start = readBox(html, element);
    const west = applyResize(start, start, [-10, 0], [-10, 0], element);

    expect(captureBoxChanges(html, start, west, readUnits(html), element)).toEqual({
      style: { width: "110px" },
    });
  });

  it("clears legacy html width and height attributes on resize", () => {
    const html = record({
      attributes: { width: "100", height: "50" },
      style: {
        position: "absolute",
        left: "10px",
        top: "20px",
        width: "100px",
        height: "50px",
      },
    });
    const start = readBox(html, element);
    const resized = applyResize(start, start, [10, 10], [0, 0], element);

    expect(captureBoxChanges(html, start, resized, readUnits(html), element)).toEqual({
      style: { width: "110px", height: "60px" },
      attributes: { width: "", height: "" },
    });
  });

  it("captures SVG attribute position changes", () => {
    const rect = record({
      kind: "svg",
      tag: "rect",
      attributes: { x: "10", y: "20" },
      style: { width: "100px", height: "50px" },
    });
    const start = readBox(rect, element);
    const current = applyDrag(start, [5, 7], element);

    expect(captureBoxChanges(rect, start, current, readUnits(rect), element)).toEqual({
      attributes: { x: "15", y: "27" },
    });
  });

  it("migrates legacy svg style sizes to attributes on resize", () => {
    const rect = record({
      kind: "svg",
      tag: "rect",
      attributes: { x: "10", y: "20" },
      style: { width: "100px", height: "50px" },
    });
    const start = readBox(rect, element);
    const resized = applyResize(start, start, [10, 10], [0, 0], element);

    expect(captureBoxChanges(rect, start, resized, readUnits(rect), element)).toEqual({
      attributes: { width: "110px", height: "60px" },
      style: { width: "", height: "" },
    });
  });

  it("uses svg width, height, and radius attribute units", () => {
    const rect = record({
      kind: "svg",
      tag: "rect",
      attributes: { width: "50%", height: "40%" },
    });
    const circle = record({
      kind: "svg",
      tag: "circle",
      attributes: { cx: "10", cy: "20", r: "5%" },
    });

    expect(readUnits(rect)).toMatchObject({ w: "%", h: "%" });
    expect(readUnits(circle)).toMatchObject({ w: "%", h: "%" });
  });

  it("captures rotation changes", () => {
    const html = record({ style: { rotate: "10deg" } });
    const start = readBox(html, element);
    const current = applyRotate(start, 35);

    expect(captureBoxChanges(html, start, current, readUnits(html), element)).toEqual({
      style: { rotate: "35deg" },
    });
  });

  it("shifts line endpoints and clears legacy translate", () => {
    const line = record({
      kind: "svg",
      tag: "line",
      attributes: { x1: "0", y1: "10", x2: "20", y2: "30" },
      style: { translate: "10px 20px" },
    });
    const start = readBox(line, element);
    const current = applyDrag(start, [5, 7], element);

    expect(captureBoxChanges(line, start, current, readUnits(line), element)).toEqual({
      attributes: { x1: "5", y1: "17", x2: "25", y2: "37" },
      style: { translate: "" },
    });
  });

  it("shifts polyline and polygon points", () => {
    for (const tag of ["polyline", "polygon"] as const) {
      const shape = record({
        kind: "svg",
        tag,
        attributes: { points: "0,0 10,0 10,10" },
      });
      const start = readBox(shape, element);
      const current = applyDrag(start, [2, 3], element);

      expect(captureBoxChanges(shape, start, current, readUnits(shape), element)).toEqual({
        attributes: { points: "2,3 12,3 12,13" },
      });
    }
  });

  it("writes transform-origin as an element-relative fill-box value", () => {
    const rect = record({
      kind: "svg",
      tag: "rect",
      attributes: { x: "10", y: "20" },
      style: {
        width: "100px",
        height: "50px",
        "transform-box": "fill-box",
        "transform-origin": "25% 25%",
      },
    });
    const start = readBox(rect, element);
    const current = { ...start, ox: 50, oy: 25 };

    expect(captureBoxChanges(rect, start, current, readUnits(rect), element)).toEqual({
      style: { "transform-origin": "50% 50%" },
    });
  });

  it("returns no changes when the box has not moved", () => {
    const html = record({ style: { left: "10px", top: "20px" } });
    const start = readBox(html, element);

    expect(captureBoxChanges(html, start, { ...start }, readUnits(html), element)).toBeNull();
  });
});

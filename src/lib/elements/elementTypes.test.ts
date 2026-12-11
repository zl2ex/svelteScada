import { describe, expect, it } from "vitest";
import type { ElementRecord } from "./elementTypes";
import {
  elementParentError,
  findContainerInsertionTarget,
  isContainerElement,
  isHtmlContainer,
  isSvgContainer,
} from "./elementTypes";

function shape(
  kind: ElementRecord["kind"],
  tag: ElementRecord["tag"],
): Pick<ElementRecord, "kind" | "tag"> {
  return { kind, tag };
}

function record(
  id: string,
  parentId: string | null,
  kind: ElementRecord["kind"],
  tag: ElementRecord["tag"],
): ElementRecord {
  return {
    id,
    parentId,
    kind,
    tag,
    sortIndex: 0,
    baseComponent: null,
    referencedComponentId: null,
    name: tag ?? kind,
    text: null,
    attributes: {},
    properties: {},
    style: {},
    styleClass: [],
    bindings: null,
    createdAt: 0,
    updatedAt: 0,
  };
}

describe("HTML child elements", () => {
  it("allows regular HTML elements to contain children", () => {
    expect(isHtmlContainer(shape("html", "span"))).toBe(true);
    expect(isContainerElement(shape("html", "section"))).toBe(true);
    expect(isContainerElement(shape("html", "p"))).toBe(true);
    expect(isContainerElement(shape("html", "button"))).toBe(true);
    expect(isContainerElement(shape("html", "table"))).toBe(true);
  });

  it("rejects void and text-only HTML parents", () => {
    for (const tag of ["br", "hr", "img", "input", "textarea", "option"] as const) {
      expect(isContainerElement(shape("html", tag))).toBe(false);
      expect(elementParentError(shape("html", "span"), shape("html", tag))).toContain(
        "cannot contain",
      );
    }
  });

  it("allows children inside regular HTML parents", () => {
    expect(elementParentError(shape("html", "span"), shape("html", "section"))).toBeNull();
    expect(elementParentError(shape("html", "p"), shape("html", "div"))).toBeNull();
  });

  it("skips non-container tags when choosing an insertion target", () => {
    const elements = {
      section: record("section", null, "html", "section"),
      span: record("span", "section", "html", "span"),
      input: record("input", "span", "html", "input"),
      textarea: record("textarea", "section", "html", "textarea"),
    };

    expect(findContainerInsertionTarget(elements, "input")).toBe("span");
    expect(findContainerInsertionTarget(elements, "textarea")).toBe("section");
    expect(findContainerInsertionTarget(elements, "span")).toBe("span");
  });
});

describe("SVG group containers", () => {
  it("treats g as an SVG and element container", () => {
    const group = shape("svg", "g");
    expect(isSvgContainer(group)).toBe(true);
    expect(isContainerElement(group)).toBe(true);
  });

  it("allows svg drawing elements inside g", () => {
    expect(elementParentError(shape("svg", "rect"), shape("svg", "g"))).toBeNull();
    expect(elementParentError(shape("svg", "circle"), shape("svg", "g"))).toBeNull();
  });

  it("allows groups inside svg and groups", () => {
    expect(elementParentError(shape("svg", "g"), shape("svg", "svg"))).toBeNull();
    expect(elementParentError(shape("svg", "g"), shape("svg", "g"))).toBeNull();
  });

  it("rejects non-SVG children inside g", () => {
    expect(elementParentError(shape("html", "div"), shape("svg", "g"))).toContain(
      "only contain SVG",
    );
  });

  it("rejects a root-level g", () => {
    expect(elementParentError(shape("svg", "g"), null)).toContain("inside an <svg> or <g>");
  });

  it("selects a g as the insertion target", () => {
    const elements = {
      svg: record("svg", null, "svg", "svg"),
      group: record("group", "svg", "svg", "g"),
      rect: record("rect", "group", "svg", "rect"),
    };

    expect(findContainerInsertionTarget(elements, "group")).toBe("group");
    expect(findContainerInsertionTarget(elements, "rect")).toBe("group");
  });
});

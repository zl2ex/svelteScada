import { describe, expect, it } from "vitest";
import { buildFolderPaths, buildTagPathLookups, buildTagPaths } from "./tagPaths";

describe("tag paths", () => {
  const folders = {
    root: { id: "root", name: "Plant", parentId: null },
    child: { id: "child", name: "Line 1", parentId: "root" },
  };

  it("builds nested folder paths", () => {
    expect(buildFolderPaths(folders)).toEqual(
      new Map([
        ["root", "/Plant"],
        ["child", "/Plant/Line 1"],
      ]),
    );
  });

  it("builds folder and parent-tag paths", () => {
    const tags = {
      motor: { id: "motor", name: "Motor", folderId: "child", parentTagId: null },
      speed: { id: "speed", name: "Speed", folderId: "child", parentTagId: "motor" },
      rootTag: { id: "rootTag", name: "Root", folderId: "root", parentTagId: null },
    };

    expect(buildTagPaths(tags, folders)).toEqual(
      new Map([
        ["motor", "/Plant/Line 1/Motor"],
        ["speed", "/Plant/Line 1/Motor.Speed"],
        ["rootTag", "/Plant/Root"],
      ]),
    );
  });

  it("builds both lookup directions", () => {
    const tags = {
      motor: { id: "motor", name: "Motor", folderId: "child", parentTagId: null },
    };
    const { idToPath, pathToId } = buildTagPathLookups(tags, folders);
    expect(idToPath.get("motor")).toBe("/Plant/Line 1/Motor");
    expect(pathToId.get("/Plant/Line 1/Motor")).toBe("motor");
  });
});

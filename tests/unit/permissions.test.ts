import { describe, expect, it } from "vitest";

import { canAccess } from "../../lib/core/permissions";

describe("canAccess", () => {
  it("enforces the NONE, VIEW, and MANAGE permission hierarchy", () => {
    expect(canAccess("NONE", "VIEW")).toBe(false);
    expect(canAccess("VIEW", "VIEW")).toBe(true);
    expect(canAccess("VIEW", "MANAGE")).toBe(false);
    expect(canAccess("MANAGE", "MANAGE")).toBe(true);
  });
});

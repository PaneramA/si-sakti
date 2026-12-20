import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany, findFirst } = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
}));

vi.mock("../../lib/core/db", () => ({
  db: {
    school: { findMany },
    schoolMembership: { findFirst },
  },
}));

import { getDashboardModel } from "../../lib/core/dashboard";

describe("getDashboardModel", () => {
  beforeEach(() => {
    findMany.mockReset();
    findFirst.mockReset();
  });

  it("counts only the schools and staff a superuser manages", async () => {
    findMany.mockResolvedValue([
      {
        id: "school-ceria",
        memberships: [
          { userId: "principal-ceria", role: "PRINCIPAL" },
          { userId: "teacher-ceria", role: "TEACHER" },
        ],
      },
    ]);

    await expect(
      getDashboardModel({
        userId: "superuser-1",
        schoolId: "school-ceria",
        role: "SUPERUSER",
      }),
    ).resolves.toMatchObject({
      kind: "superuser",
      schoolCount: 1,
      principalCount: 1,
      teacherCount: 1,
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          memberships: {
            some: { userId: "superuser-1", role: "SUPERUSER" },
          },
        },
      }),
    );
  });

  it("keeps Finance out of a teacher dashboard without VIEW access and resolves active schoolLogoFileId", async () => {
    findFirst.mockResolvedValue({
      school: {
        name: "TK Ceria",
        logoFile: { id: "logo-active", archivedAt: null },
      },
      permissions: [
        { module: "DASHBOARD", level: "VIEW" },
        { module: "STUDENTS", level: "VIEW" },
        { module: "FINANCE", level: "NONE" },
      ],
    });

    const model = await getDashboardModel({
      userId: "teacher-1",
      schoolId: "school-ceria",
      role: "TEACHER",
    });

    expect(model).toMatchObject({
      kind: "school",
      schoolName: "TK Ceria",
      schoolLogoFileId: "logo-active",
      role: "TEACHER",
    });
    expect(model.kind === "school" && model.allowedModules).not.toContain(
      "FINANCE",
    );
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: "teacher-1",
          schoolId: "school-ceria",
          role: "TEACHER",
        },
      }),
    );
  });

  it("returns null schoolLogoFileId when the referenced logo asset is archived", async () => {
    findFirst.mockResolvedValue({
      school: {
        name: "TK Arsip",
        logoFile: { id: "logo-old", archivedAt: new Date("2026-12-01T00:00:00.000Z") },
      },
      permissions: [{ module: "DASHBOARD", level: "VIEW" }],
    });

    const model = await getDashboardModel({
      userId: "teacher-2",
      schoolId: "school-arsip",
      role: "TEACHER",
    });

    expect(model).toMatchObject({
      kind: "school",
      schoolName: "TK Arsip",
      schoolLogoFileId: null,
    });
  });
});

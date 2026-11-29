import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany, findFirst } = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
}));

vi.mock("../../lib/db", () => ({
  db: {
    school: { findMany },
    schoolMembership: { findFirst },
  },
}));

import { getDashboardModel } from "../../lib/dashboard";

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

  it("keeps Finance out of a teacher dashboard without VIEW access", async () => {
    findFirst.mockResolvedValue({
      school: { name: "TK Ceria" },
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
});

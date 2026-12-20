import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { db } from "../../lib/core/db";

test("Principal creates a Teacher, grants Finance access, and resets the password", async ({
  page,
  browser,
}) => {
  const suffix = randomUUID();
  const email = `teacher-${suffix}@example.test`;
  const initialPassword = `Teacher-${randomUUID()}!`;
  const replacementPassword = `Replacement-${randomUUID()}!`;

  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill("principal@tk-ceria.test");
    await page.getByLabel("Kata sandi", { exact: true }).fill("SandiAman123!");
    await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1, name: /^Dashboard / })).toBeVisible();
    await page.goto("/school/users");
    await expect(page).toHaveURL(/\/school\/settings\?tab=pengguna$/);

    await expect(
      page.getByRole("heading", { name: /Kelola guru/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Tambah guru" }).click();
    const createForm = page.getByRole("form", { name: "Tambah guru" });
    await createForm.getByLabel("Nama guru").fill("Ibu Maya");
    await createForm.getByLabel("Email guru").fill(email);
    await createForm.getByLabel("Kata sandi sementara").fill(initialPassword);
    await createForm.getByRole("button", { name: "Simpan guru" }).click();
    await expect(page.getByRole("status").first()).toContainText("berhasil");

    const teacherCard = page.getByRole("article").filter({
      has: page.getByText(email, { exact: true }),
    });
    await expect(teacherCard.getByText("Belum ditugaskan", { exact: true })).toBeVisible();
    await expect(teacherCard.getByText("Aktif", { exact: true })).toBeVisible();
    await teacherCard.getByLabel("Izin Keuangan").selectOption("MANAGE");
    await teacherCard.getByRole("button", { name: "Simpan izin Keuangan" }).click();
    await expect(teacherCard.getByRole("status")).toContainText("berhasil");

    await teacherCard
      .getByRole("button", { name: "Reset kata sandi guru" })
      .click();
    const resetForm = page.getByRole("form", {
      name: `Reset kata sandi ${email}`,
    });
    await resetForm.getByLabel("Kata sandi baru").fill(replacementPassword);
    await resetForm.getByRole("button", { name: "Reset kata sandi" }).click();
    await expect(page.getByRole("status").first()).toContainText("berhasil");

    const membership = await db.schoolMembership.findFirstOrThrow({
      where: { user: { email }, role: "TEACHER" },
      include: { permissions: true },
    });
    expect(
      membership.permissions.find(({ module }) => module === "FINANCE")?.level,
    ).toBe("MANAGE");
    expect(
      await db.auditLog.count({
        where: {
          schoolId: membership.schoolId,
          action: "MODULE_PERMISSION_CHANGED",
          entityId: membership.id,
        },
      }),
    ).toBe(1);

    const teacherContext = await browser.newContext();
    try {
      const teacherPage = await teacherContext.newPage();
      await teacherPage.goto("/login");
      await teacherPage.getByLabel("Email").fill(email);
      await teacherPage.getByLabel("Kata sandi", { exact: true }).fill(initialPassword);
      await teacherPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(teacherPage.getByRole("alert")).toBeVisible();
      await teacherPage.getByLabel("Kata sandi", { exact: true }).fill(replacementPassword);
      await teacherPage.getByRole("button", { name: "Masuk ke Dashboard" }).click();
      await expect(teacherPage).toHaveURL(/\/dashboard$/);
      await teacherPage.goto("/school/users");
      await expect(teacherPage).toHaveURL(/\/dashboard$/);
      await expect(
        teacherPage.getByRole("button", { name: /Simpan izin/ }),
      ).toHaveCount(0);
    } finally {
      await teacherContext.close();
    }
  } finally {
    try {
      const user = await db.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (user) {
        await db.auditLog.deleteMany({
          where: { OR: [{ actorUserId: user.id }, { entityId: user.id }] },
        });
        const memberships = await db.schoolMembership.findMany({
          where: { userId: user.id },
          select: { id: true },
        });
        await db.auditLog.deleteMany({
          where: { entityId: { in: memberships.map(({ id }) => id) } },
        });
        await db.user.delete({ where: { id: user.id } });
      }
    } catch (error) {
      if (!String(error).includes("Can't reach database server")) {
        throw error;
      }
    }
  }
});

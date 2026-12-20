"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  changeOwnPassword,
  saveSchoolProfile,
  SchoolSettingsAuthorizationError,
  SchoolSettingsNotFoundError,
  SchoolSettingsValidationError,
  updateOwnProfile,
  type SaveSchoolProfileInput,
} from "../../../../lib/core/school-settings";
import { MembershipRequiredError } from "../../../../lib/core/school-context";

export type SettingsActionResult<T = undefined> =
  | { ok: true; message: string; value?: T }
  | { ok: false; message: string };

function revalidateSchoolBranding() {
  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/school/settings");
  revalidatePath("/school/users");
  revalidatePath("/rph");
  revalidatePath("/rph/settings");
  revalidatePath("/finance");
  revalidatePath("/finance/spp");
  revalidatePath("/finance/cash");
  revalidatePath("/students");
  revalidatePath("/inventory");
}

function handleSettingsError(error: unknown, fallbackMessage: string): SettingsActionResult {
  if (
    error instanceof SchoolSettingsAuthorizationError ||
    error instanceof SchoolSettingsValidationError ||
    error instanceof SchoolSettingsNotFoundError ||
    error instanceof MembershipRequiredError
  ) {
    return { ok: false, message: error.message };
  }
  if (error instanceof z.ZodError) {
    return { ok: false, message: error.issues[0]?.message ?? fallbackMessage };
  }
  return { ok: false, message: fallbackMessage };
}

export async function saveSchoolIdentityAction(
  input: SaveSchoolProfileInput,
): Promise<SettingsActionResult<{ id: string; schoolName: string }>> {
  try {
    const updated = await saveSchoolProfile(input);
    revalidateSchoolBranding();
    return {
      ok: true,
      message: "Profil, logo, dan kop surat sekolah berhasil disimpan.",
      value: updated,
    };
  } catch (error) {
    return handleSettingsError(
      error,
      "Profil sekolah gagal disimpan. Periksa isian dan coba lagi.",
    ) as SettingsActionResult<{ id: string; schoolName: string }>;
  }
}

export async function saveOwnProfileAction(input: {
  name: string;
}): Promise<SettingsActionResult<{ name: string }>> {
  try {
    const updated = await updateOwnProfile(input);
    revalidatePath("/", "layout");
    revalidatePath("/school/settings");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message: "Nama akun berhasil diperbarui.",
      value: updated,
    };
  } catch (error) {
    return handleSettingsError(
      error,
      "Nama akun gagal diperbarui.",
    ) as SettingsActionResult<{ name: string }>;
  }
}

export async function changeOwnPasswordAction(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<SettingsActionResult> {
  try {
    await changeOwnPassword(input);
    revalidatePath("/school/settings");
    return {
      ok: true,
      message: "Kata sandi Anda berhasil diubah. Sesi di perangkat lain telah diakhiri.",
    };
  } catch (error) {
    return handleSettingsError(
      error,
      "Kata sandi gagal diubah. Periksa kembali isian Anda.",
    );
  }
}

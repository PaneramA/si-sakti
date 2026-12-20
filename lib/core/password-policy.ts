import { hash } from "bcryptjs";
import { z } from "zod";

// Retain the forms' minimum length; bcrypt must never truncate UTF-8 input.
export const passwordSchema = z.string().min(12, "Kata sandi minimal 12 karakter.").refine(
  (password) => {
    const bytes = Buffer.byteLength(password, "utf8");
    return bytes >= 8 && bytes <= 72;
  },
  "Kata sandi harus 8–72 byte UTF-8.",
);

export async function hashControlledPassword(password: string) {
  return hash(passwordSchema.parse(password), 12);
}

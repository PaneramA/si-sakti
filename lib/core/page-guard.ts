import { redirect } from "next/navigation";

type ErrorClass = abstract new (...args: never[]) => Error;

export async function guardPage<T>(
  loader: () => Promise<T>,
  options: {
    catchErrors: ErrorClass[];
    redirectTo?: string;
  },
): Promise<T> {
  try {
    return await loader();
  } catch (error) {
    if (options.catchErrors.some((ErrClass) => error instanceof ErrClass)) {
      redirect(options.redirectTo ?? "/dashboard");
    }
    throw error;
  }
}

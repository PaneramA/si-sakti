import { SchoolPageShell } from "../../../../components/dashboard/school-page-shell";
import { ClassesSettings } from "../../../../components/students/classes-settings";
import { guardPage } from "../../../../lib/core/page-guard";
import {
  getClassesManagementData,
  StudentsAuthorizationError,
} from "../../../../lib/students/students";

export default async function StudentsClassesPage() {
  const data = await guardPage(() => getClassesManagementData(), {
    catchErrors: [StudentsAuthorizationError],
    redirectTo: "/students",
  });
  return (
    <SchoolPageShell>
      <ClassesSettings {...data} />
    </SchoolPageShell>
  );
}

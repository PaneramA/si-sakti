import type { StudentStatus } from "@prisma/client";

import { SchoolPageShell } from "../../../components/dashboard/school-page-shell";
import { StudentsView } from "../../../components/students/students-view";
import { guardPage } from "../../../lib/core/page-guard";
import {
  listStudentsPageData,
  StudentsAuthorizationError,
} from "../../../lib/students/students";

const validStatuses = new Set<StudentStatus>(["ACTIVE", "INACTIVE", "GRADUATED"]);

function parseFilters(params: Record<string, string | string[] | undefined>) {
  const classId =
    typeof params.classId === "string" && params.classId.trim().length > 0
      ? params.classId.trim()
      : undefined;
  const status =
    typeof params.status === "string" &&
    validStatuses.has(params.status as StudentStatus)
      ? (params.status as StudentStatus)
      : undefined;
  const query =
    typeof params.query === "string" && params.query.trim().length > 0
      ? params.query.trim().slice(0, 120)
      : undefined;

  return { classId, status, query };
}

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawParams = await searchParams;
  const filters = parseFilters(rawParams);
  const initialBanner =
    typeof rawParams.notice === "string" && rawParams.notice.trim().length > 0
      ? rawParams.notice.trim().slice(0, 240)
      : "";
  const data = await guardPage(() => listStudentsPageData(filters), {
    catchErrors: [StudentsAuthorizationError],
  });

  return (
    <SchoolPageShell>
      <StudentsView
        canManageClasses={data.access.canManageClasses}
        canManageStudents={data.access.canManageStudents}
        classes={data.classes}
        customColumns={data.customColumns}
        filters={filters}
        initialBanner={initialBanner}
        isTeacher={data.access.membership.role === "TEACHER"}
        students={data.students}
      />
    </SchoolPageShell>
  );
}

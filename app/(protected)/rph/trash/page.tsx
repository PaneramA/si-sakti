import Link from "next/link";
import { redirect } from "next/navigation";

import { RphTrashList } from "../../../../components/rph/rph-trash-list";
import { guardPage } from "../../../../lib/core/page-guard";
import {
  getRphAccess,
  listTrashedRphPlans,
  RphAuthorizationError,
} from "../../../../lib/rph/rph";

export default async function RphTrashPage() {
  const { access, items } = await guardPage(
    async () => {
      const access = await getRphAccess();
      if (!access.canManagePlan && !access.canManageSettings) {
        redirect("/rph");
      }
      const items = await listTrashedRphPlans();
      return { access, items };
    },
    { catchErrors: [RphAuthorizationError] },
  );

  return (
    <div className="w-full min-w-0 px-3.5 py-4 sm:px-5 lg:px-6">
      <div className="w-full min-w-0 space-y-4">
        <header className="space-y-1.5">
          <Link
            className="text-xs font-semibold text-[#0F5C58] hover:underline"
            href="/rph"
          >
            ← Kembali ke RPH
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Tempat Sampah RPH
          </h1>
          <p className="text-xs text-stone-600 sm:text-sm">
            RPH yang dihapus disimpan sementara selama 30 hari sebelum dihapus permanen otomatis beserta file lampiran yang tidak dipakai RPH lain.
          </p>
        </header>

        <RphTrashList items={items} showCreator={access.canManageSettings} />
      </div>
    </div>
  );
}

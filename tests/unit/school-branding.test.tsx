import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../components/auth/logout-button", () => ({
  LogoutButton: () => <button>Keluar</button>,
}));

import { DashboardShell } from "../../components/dashboard/dashboard-shell";
import { ReceiptView, type ReceiptDetailView } from "../../components/finance/receipt-view";

const receiptBase: ReceiptDetailView = {
  id: "rec-1",
  receiptNumber: "KW-2026-001",
  issuedAt: "2026-12-08",
  schoolName: "TK Bunga Bangsa",
  amount: 250000,
  paidAt: "2026-12-08",
  method: "CASH",
  note: "",
  status: "POSTED",
  voidReason: null,
  recordedByName: "Kepala Sekolah",
  studentName: "Siti",
  studentNumber: "S-001",
  guardianName: "Ibu Ani",
  billTitle: "SPP Desember",
  billAmount: 250000,
};

describe("Dynamic school branding in DashboardShell and ReceiptView", () => {
  it("renders uploaded school logo image in desktop sidebar and mobile header, falling back when absent", () => {
    const withLogo = renderToStaticMarkup(
      <DashboardShell
        logoFileId="logo-1"
        navigation={[{ label: "Dashboard", href: "/dashboard", icon: "dashboard" }]}
        subtitle="Kepala Sekolah"
        title="TK Bunga Bangsa"
      >
        <div>Isi</div>
      </DashboardShell>,
    );

    const imgMatches = withLogo.match(/src="\/api\/files\/logo-1"/g) ?? [];
    expect(imgMatches).toHaveLength(2);
    expect(withLogo).toContain('alt="Logo TK Bunga Bangsa"');
    expect(withLogo).toContain("SI-SAKTI");
    expect(withLogo).toContain("TK Bunga Bangsa");

    const withoutLogo = renderToStaticMarkup(
      <DashboardShell
        logoFileId={null}
        navigation={[{ label: "Dashboard", href: "/dashboard", icon: "dashboard" }]}
        subtitle="Kepala Sekolah"
        title="TK Tanpa Logo"
      >
        <div>Isi</div>
      </DashboardShell>,
    );

    expect(withoutLogo).not.toContain("/api/files/");
    expect(withoutLogo).toContain("<svg");
    expect(withoutLogo).toContain("TK Tanpa Logo");
  });

  it("renders uploaded school logo on printed SPP receipts when provided", () => {
    const withLogo = renderToStaticMarkup(
      <ReceiptView receipt={{ ...receiptBase, schoolLogoFileId: "logo-99" }} />,
    );
    expect(withLogo).toContain('src="/api/files/logo-99"');
    expect(withLogo).toContain('alt="Logo TK Bunga Bangsa"');

    const withoutLogo = renderToStaticMarkup(
      <ReceiptView receipt={{ ...receiptBase, schoolLogoFileId: null }} />,
    );
    expect(withoutLogo).not.toContain("/api/files/");
  });
});

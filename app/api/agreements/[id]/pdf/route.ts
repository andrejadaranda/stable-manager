// Opens a client's signed agreement PDF inline. Staff only — enforced by
// getAgreementPdf (role check) and RLS on agreement_files.
import { getAgreementPdf } from "@/services/agreements";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!UUID_RE.test(params.id)) return new Response("Not found", { status: 404 });
  let pdf: Awaited<ReturnType<typeof getAgreementPdf>> = null;
  try {
    pdf = await getAgreementPdf(params.id);
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  if (!pdf) return new Response("Not found", { status: 404 });
  return new Response(pdf.bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdf.name.replace(/[^A-Za-z0-9._-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

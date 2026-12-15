import { letterContentDisposition } from '@/domain/letter-filename';
import { PDFDocument } from "pdf-lib";
import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOCUMENT_BUCKET, hashBytes, storeBytes } from "@/server/letter-workflow";
import { DispositionResultError, placeDispositionResult, dispositionDecisionText, DISPOSITION_RESULT_VERSION } from "@/server/disposition-overlay";

export const maxDuration = 60;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireUser();
    const { id } = await params;
    const db = await createClient();
    const { data: task } = await db.from("dispositions")
       .select("letter_id,source_dispatch_id,subject,giver_id,status,request_decision,request_note,follow_up_note,review_note,giver:profiles!giver_id(full_name),assignee:profiles!recipient_id(full_name)")
      .eq("id", id).is("archived_reason",null).not("request_decision", "is", null).maybeSingle();
    if (!task) return new NextResponse("Hasil disposisi tidak tersedia.", { status: 404 });
    const { data: dispatch } = await db.from("internal_dispatches")
      .select("storage_path,file_hash,file_format,official_number")
      .eq("id", task.source_dispatch_id).eq("letter_id", task.letter_id).eq("primary_recipient_id",task.giver_id).maybeSingle();
    if (!dispatch || dispatch.file_format !== "PDF") {
      return new NextResponse("Surat asal tidak tersedia untuk akun ini.", { status: 404 });
    }

    const admin = createAdminClient();
    const getSaved = async () => {
      const { data, error } = await admin.from("disposition_pdf_versions")
        .select("storage_path,file_hash").eq("disposition_id", id)
        .eq("source_dispatch_id", task.source_dispatch_id).maybeSingle();
      if (error) throw new Error("Versi hasil tidak dapat dimuat.");
      return data;
    };
    const download = async (path: string, hash: string) => {
      const file = await admin.storage.from(DOCUMENT_BUCKET).download(path);
      if (file.error || !file.data) throw new Error("Arsip surat tidak tersedia.");
      const bytes = new Uint8Array(await file.data.arrayBuffer());
      if (hashBytes(bytes) !== hash) throw new Error("Arsip surat tidak cocok.");
      return bytes;
    };
    const reply = (bytes: Uint8Array) => new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": letterContentDisposition(task.subject,"PDF",true,true),
        "Cache-Control": "private, no-store",
      },
    });
    const finalResult=task.status==="DONE";
    const previous = finalResult ? await getSaved() : null;
    const original = await download(dispatch.storage_path, dispatch.file_hash);
    // Cache lama yang menambahkan halaman disposisi harus dirender ulang.
    if (previous) {
      const cached = await download(previous.storage_path, previous.file_hash);
      const [cachedPdf, sourcePdf] = await Promise.all([
        PDFDocument.load(cached, { updateMetadata: false }),
        PDFDocument.load(original, { updateMetadata: false }),
      ]);
      if (cachedPdf.getSubject() === DISPOSITION_RESULT_VERSION && cachedPdf.getPageCount() === sourcePdf.getPageCount()) return reply(cached);
    }

    const fullName=(value:unknown)=>((Array.isArray(value)?value[0]:value) as {full_name?:string}|null)?.full_name?.trim();
    const decision=task.request_decision;
    if(decision!=="APPROVED"&&decision!=="REJECTED"&&decision!=="FOLLOW_UP")
      return new NextResponse("Keputusan disposisi tidak tersedia.", {status:404});
    const resultText=[
      dispositionDecisionText(decision,task.request_note,fullName(task.giver),fullName(task.assignee)),
      finalResult&&decision==="FOLLOW_UP"&&task.follow_up_note&&`Hasil tindak lanjut: ${task.follow_up_note}`,
      finalResult&&decision==="FOLLOW_UP"&&task.review_note&&`Catatan pemeriksaan: ${task.review_note}`,
    ].filter(Boolean).join("\n");
    // Hasil ditulis di dalam kotak disposisi pada halaman surat. Tidak ada halaman tambahan.
    const output = await placeDispositionResult(original, resultText);
    // Cache lama bersifat immutable pada schema saat ini; jangan menimpa arsipnya.
    if (previous || !finalResult) return reply(output);
    const stored = await storeBytes(actor.id, output, "PDF");
    const { error } = await admin.from("disposition_pdf_versions").insert({
      disposition_id: id, source_dispatch_id: task.source_dispatch_id, storage_path: stored.path, file_hash: stored.hash,
    });
    if (!error) return reply(output);
    const saved = await getSaved();
    if (saved?.storage_path !== stored.path) await admin.storage.from(DOCUMENT_BUCKET).remove([stored.path]);
    if (!saved) throw new Error("Versi hasil belum tersimpan.");
    return reply(await download(saved.storage_path, saved.file_hash));
  } catch (error) {
    if (error instanceof DispositionResultError) return new NextResponse(error.message, { status: 422 });
    return new NextResponse("Surat dan hasil disposisi belum dapat diunduh.", { status: 500 });
  }
}

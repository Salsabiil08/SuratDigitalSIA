"use server";
import {readCommentContext} from '@/server/letter-comments';
import {assertPeerLetterPlan} from "@/server/peer-internal";
import {readDispositionLetterContext} from "@/server/disposition-integration";
import {readReplyContext} from "@/server/official-replies";
import { requireUser } from "@/server/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  readLetter,
  downloadVersion,
  peopleOptions,
  storeBytes,
} from "@/server/letter-workflow";
import { personOptionLabel } from '@/domain/person-identity';
import { jakartaDate } from '@/domain/workflow';
import { inspectDocument } from "@/lib/letter-document";
import { revalidatePath } from "next/cache";

interface Correspondent {
  full_name?: string | null;
  assignments?: {
    is_active: boolean;
    start_date?: string | null;
    end_date?: string | null;
    position?: { code: string; name: string; is_active: boolean } | null;
    unit?: { name: string; is_active: boolean } | null;
  }[];
}

function correspondentLabel(profile?: Correspondent | null) {
  if (!profile?.full_name) return '';
  const today = jakartaDate();
  const assignment = profile.assignments?.filter(a=>a.is_active && a.position?.is_active && a.unit?.is_active
    && (!a.start_date || a.start_date<=today) && (!a.end_date || a.end_date>=today))
    .sort((a,b)=>(b.start_date||'').localeCompare(a.start_date||''))[0];
  return personOptionLabel({name:profile.full_name,title:assignment?.position?.name,
    position:assignment?.position?.code,unitName:assignment?.unit?.name});
}

export async function getWorkflowOptions() {
  return peopleOptions();
}
export async function getWorkflowLetter(id: string) {
  const user = await requireUser();
  const l = await readLetter(id);
  const db = await createClient();
  const [
    { data: attachments, error: attError },
    { data: versions, error: ve },
    { data: approvals, error: ae },
    { data: signatures, error: se },
    { data: billing, error: be },
    { data: items, error: ie },
    { data: cancellations, error: ce },
    { data: reviews, error: re },
    { data: delivery, error: de },
    replyContext,
    dispositionContext,
    commentContext,
    finalizeAccess,
  ] = await Promise.all([
    db.from("letter_attachments").select("id,file_name,size_bytes").eq("letter_id",id).order("created_at"),
    db
      .from("letter_versions")
      .select(
        "id,version_no,version_kind,file_format,file_hash,content_html,content_format,created_at,created_by,original_name",
      )
      .eq("letter_id", id)
      .order("version_no", { ascending: false }),
    db
      .from("approval_steps")
      .select("*,approver:profiles!approval_steps_approver_id_fkey(full_name)")
      .eq("letter_id", id)
      .order("cycle", { ascending: false })
      .order("step_order"),
    db
      .from("signature_requests")
      .select(
        "id,letter_id,signer_id,sign_order,signer_role,status,uploaded_at,stamp_included,method,signer:profiles!signature_requests_signer_id_fkey(full_name)",
      )
      .eq("letter_id", id)
      .order("sign_order"),
    db.from("billing_details").select("*").eq("letter_id", id).maybeSingle(),
    db
      .from("billing_items")
      .select("description,amount,document_number,payee_name,bank_name,account_number")
      .eq("letter_id", id)
      .order("line_no"),
    db
      .from("cancellation_requests")
      .select(
        "id,status,reason,cancellation_authorizations(authorizer_id,decision)",
      )
      .eq("letter_id", id)
      .order("created_at", { ascending: false }),
    db.from('review_steps').select('*,reviewer:profiles!review_steps_reviewer_id_fkey(full_name),comments:review_comments(*)').eq('letter_id', id).order('cycle', { ascending: false }),
    createAdminClient().rpc('get_internal_delivery_context',{p_actor:user.id,p_letter:id}),
    readReplyContext(id),
    readDispositionLetterContext(id),
    readCommentContext(id),
    !l.finalized_at && ["NUMBERED", "READY_TO_ISSUE"].includes(l.status) && !l.number_only_import
      ? createAdminClient().rpc("can_finalize_letter_output", { p_actor: user.id, p_letter: id })
      : null,
  ]);
  if (finalizeAccess?.error) throw new Error("Kewenangan finalisasi belum dapat dimuat.");
  if(attError)throw new Error("Lampiran belum dapat dimuat.");
  if (ve || ae || se || ce || re || be || ie) throw new Error((ve || ae || se || ce || re || be || ie)!.message);
  if(de)throw new Error('Informasi pengiriman belum dapat diambil.');
  let ccOptions: {id:string;full_name:string}[]=[];
  if(delivery?.ccEnabled&&delivery?.canDispatch){const {data:ccPeople,error:cce}=await db.from('profiles').select('id,full_name').eq('is_active',true);if(cce)throw new Error('Penerima tembusan belum dapat diambil.');ccOptions=ccPeople||[];}
  let manualNumber:any=null;
  if(l.manual_number_reservation_id){const {data:r,error}=await createAdminClient().from("manual_number_reservations").select("id,official_number,subject,reserved_signer_id,letter_id,status").eq("id",l.manual_number_reservation_id).eq("letter_id",id).single();if(error||!r)throw new Error("Nomor yang dicadangkan belum dapat dimuat.");manualNumber=r;}
  return {
    attachments:attachments||[],
    manualNumber,
    commentContext,
    dispositionContext,
    replyContext,
    ccOptions,
    delivery,
    letter: l,
    officialSenderLabel: correspondentLabel(l.sender) || (l.type?.category==='BILLING' ? (signatures?.find(s=>s.sign_order===1)?.signer as unknown as Correspondent|null)?.full_name : '') || '',
    officialRecipientLabel: correspondentLabel(l.recipient) || (l.type?.category==='BILLING' ? (signatures?.find(s=>s.sign_order===2)?.signer as unknown as Correspondent|null)?.full_name : '') || '',
    versions: versions || [],
    approvals: approvals || [],
    signatures: signatures || [],
    billing,
    items: (items || []).map(i=>({description:i.description,amount:Number(i.amount),documentNumber:i.document_number||'',payeeName:i.payee_name||billing?.payee_name||'',bankName:i.bank_name||'',accountNumber:i.account_number||billing?.account_number||''})),
    cancellations: cancellations || [],
    reviews: reviews || [],
    isCreator: l.creator_id === user.id,
    canFinalizeOutput: finalizeAccess?.data === true,
    userId: user.id,
    userPosition: user.position?.code,
  };
}
export async function reviewLetterAction(
  id: string,
  action: "PREVIEW" | "SUBMIT" | "APPROVE" | "REJECT" | "REQUEST_REVISION" | "COMMENT",
  revision: number,
  note?: string,
  confirmCreatorApproval = false,
  applyStamp = false,
) {
  try {
    const user = await requireUser();
    const l = await readLetter(id);
    if (action === "SUBMIT") {
      await assertPeerLetterPlan(l);
      const doc = await downloadVersion(l, false);
      if(l.manual_number_reservation_id){
        const {data:r,error}=await createAdminClient().from("manual_number_reservations").select("uploaded_version_id,uploaded_hash,confirmed_at,owner_id").eq("id",l.manual_number_reservation_id).eq("letter_id",id).single();
        if(error || !r || r.owner_id!==user.id || !r.confirmed_at || r.uploaded_version_id!==doc.version.id || r.uploaded_hash!==doc.version.file_hash)throw new Error("Konfirmasi ulang dokumen yang sudah diberi nomor.");
      }
      if(l.number_only_import) await inspectDocument(doc.bytes,doc.format);
      else await inspectDocument(
        doc.bytes,
        doc.format,
        l.signature_mode==='EXTERNAL'||(l.source==='UPLOAD'&&!l.official_sender_id)?0:l.required_signature_count,
        l.signature_mode==='EXTERNAL'||(l.source==='UPLOAD'&&!l.official_sender_id)?[]:l.signature_areas,
        true,
        ...(l.manual_number_reservation_id ? [false] : []),
      );
      if (doc.format === "PDF" && !l.number_only_import && !l.manual_number_reservation_id && !l.number_area)
        throw new Error(
          "Tentukan area nomor resmi pada PDF sebelum mengajukan.",
        );
    }
    const signing=!l.number_only_import&&!!l.official_sender_id&&l.required_signature_count>0;
    const creatorSigns=signing&&action==='SUBMIT'&&l.required_signature_count===2&&l.signer_ids.includes(user.id);
    const db=createAdminClient();
    if(creatorSigns&&!confirmCreatorApproval)throw new Error("Konfirmasikan pengajuan dan penggunaan TTD Anda.");
    const {data,error}=l.number_only_import&&(action==='SUBMIT'||action==='APPROVE')
      ? await db.rpc('advance_number_only_import',{p_actor:user.id,p_letter:id,p_action:action,p_revision:revision,p_confirm_self:confirmCreatorApproval,p_note:note||null})
      : signing&&(action==='APPROVE'||creatorSigns)
      ? await db.rpc('confirm_r05_signing',{p_actor:user.id,p_letter:id,p_revision:revision,p_mode:creatorSigns?'SUBMIT':'APPROVE',p_stamp:applyStamp,p_note:note||null})
      : action==='SUBMIT'
      ? await db.rpc('submit_letter_for_approval',{p_actor:user.id,p_letter:id,p_revision:revision,p_confirm_self:confirmCreatorApproval})
      : await db.rpc('review_letter',{p_actor:user.id,p_letter:id,p_action:action,p_revision:revision,p_note:note||null});
    if(error)throw new Error(error.message);
    for (const p of [
      "/surat",
      "/kotak-masuk",
      "/pemeriksaan",
      "/pengesahan",
      "/",
      `/surat/${id}`,
    ])
      revalidatePath(p);
    if(signing&&data==='NUMBERED'){
      const result=await retryR05OutputAction(id);
      if(!result.success)throw new Error("Persetujuan dan nomor tersimpan. "+result.error);
    }
    if (action === "APPROVE" && data === "NUMBERED" && !signing &&
        l.official_sender_id && !l.number_only_import && !l.manual_number_reservation_id) {
      const numbered = await readLetter(id);
      const result = await finalizeLetterAction(id, numbered.revision, false);
      if (!result.success)
        throw new Error("Persetujuan dan nomor tersimpan. " + result.error);
    }
    return { success: true, status: data };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Proses gagal.",
    };
  }
}
export async function retryR05OutputAction(id:string) {
  try {
    const {finishAuthorizedOutput}=await import('@/server/r05-authorized-output');
    await finishAuthorizedOutput(id);
    revalidatePath('/surat');
    revalidatePath('/kotak-masuk');
    revalidatePath(`/surat/${id}`);
    return {success:true};
  } catch(e) {
    return {success:false,error:e instanceof Error?e.message:'Pengesahan atau PDF belum selesai. Coba lagi.'};
  }
}

export async function confirmR05OwnSignatureAction(id:string,revision:number,stamp:boolean) {
  try {
    const user=await requireUser();
    const {error}=await createAdminClient().rpc('confirm_r05_signing',{
      p_actor:user.id,p_letter:id,p_revision:revision,p_mode:'SELF',p_stamp:stamp,
    });
    if(error)throw new Error(error.message);
    return retryR05OutputAction(id);
  } catch(e) {return {success:false,error:e instanceof Error?e.message:'Konfirmasi TTD gagal.'};}
}

export async function finalizeLetterAction(
  id: string,
  revision: number,
  externalConfirmed: boolean,
) {
  try {
    const user = await requireUser();
    let letter=await readLetter(id);
    const db = createAdminClient();
    const access = await db.rpc("can_finalize_letter_output", { p_actor: user.id, p_letter: id });
    if (access.error) throw new Error("Kewenangan finalisasi belum dapat diperiksa.");
    if (access.data !== true) throw new Error("Anda tidak berwenang memfinalisasi surat ini.");
    if(letter.number_only_import) throw new Error("Masukkan nomor resmi pada dokumen asli di luar SIADocs.");
    if(letter.finalized_at) return {success:true};
    let error;
    if(letter.official_sender_id&&letter.required_signature_count===0&&
        letter.status==='READY_TO_ISSUE') {
      if(letter.revision!==revision) throw new Error("Versi surat berubah. Pratinjau ulang sebelum finalisasi.");
      const {issueLetterNumberAction}=await import('./approvals');
      const numbered=await issueLetterNumberAction(id);
      if(!numbered.success) throw new Error(numbered.error);
      letter=await readLetter(id);
      revision=letter.revision;
    }
    if(letter.official_sender_id) {
      if(letter.status!=="NUMBERED" || letter.revision!==revision) throw new Error("Nomor belum terbit atau versi surat berubah.");
      if(letter.required_signature_count>0&&letter.signature_status!=="UPLOADED") throw new Error("Seluruh TTD wajib harus selesai.");
      let source = await downloadVersion(letter);
      if (source.version.version_kind === "DRAFT" && letter.required_signature_count === 0) {
        const document = await storeBytes(user.id, source.bytes, source.format);
        const stored = await db.rpc("record_numbered_document", {
          p_actor: user.id, p_letter: id, p_previous_version: source.version.id, p_document: document,
        });
        if (stored.error) throw new Error(stored.error.message);
        letter = await readLetter(id);
        revision = letter.revision;
        source = await downloadVersion(letter, false);
      }
      let pdf=null;
      if(source.format==="DOCX") {
        const {renderFinalPdf}=await import("@/server/render-final-pdf");
        let bytes;
        try { bytes=await renderFinalPdf(source.bytes); }
        catch { throw new Error("PDF resmi belum dapat dibuat dari versi ini. Periksa pratinjau dan coba lagi."); }
        pdf=await storeBytes(user.id,bytes,"PDF");
      }
      ({error}=await db.rpc("finalize_letter_with_pdf", {
        p_actor:user.id,p_letter:id,p_revision:revision,p_source:source.version.id,p_pdf:pdf,
      }));
    } else {
      ({error}=await db.rpc("finalize_letter", {
        p_actor:user.id,p_letter:id,p_revision:revision,p_external_confirmed:externalConfirmed,
      }));
    }
    if (error) throw new Error(error.message);
    revalidatePath("/surat");
    revalidatePath(`/surat/${id}`);
    return { success: true };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Finalisasi gagal.",
    };
  }
}

export async function restartApprovalAction(id:string, revision:number, reason:string) {
  try {
    const user=await requireUser();
    const {error}=await createAdminClient().rpc('restart_letter_approval',{p_actor:user.id,p_letter:id,p_revision:revision,p_reason:reason});
    if(error) throw new Error(error.message);
    for(const path of ['/surat','/kotak-masuk','/pemeriksaan',`/surat/${id}`]) revalidatePath(path);
    return {success:true};
  }catch(e){return {success:false,error:e instanceof Error?e.message:'Pengajuan belum dapat dikoreksi.'};}
}

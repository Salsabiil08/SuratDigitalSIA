"use client";
import {cancellationFeedback} from "@/domain/cancellation-feedback";
import {LetterCommentsPanel} from "@/components/letters/letter-comments-panel";
import {responseLabel} from "@/domain/letter-comments";
import {ActionNotice} from "@/components/ui/action-notice";
import {DispositionLetterPanel} from "@/components/letters/disposition-letter-panel";
import {OfficialReplyPanel} from "@/components/letters/official-reply-panel";
import { sendInternalLetterAction,receiveInternalLetterAction } from "@/server/actions/delivery";
import {useSearchParams} from "next/navigation";
import { displayLabel } from "@/domain/display-labels";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  getWorkflowLetter,
  reviewLetterAction,
  finalizeLetterAction,
  retryR05OutputAction,
  confirmR05OwnSignatureAction,
  restartApprovalAction,
} from "@/server/actions/workflow";
import { issueLetterNumberAction } from "@/server/actions/approvals";
import { cancellationAction } from "@/server/actions/cancellations";
import { workflowLabel } from "@/domain/workflow";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DocumentDownloads } from "@/components/letters/document-downloads";
import { DocumentPreview } from "@/components/letters/document-preview";
import {startLiveUpdates} from "@/domain/live-updates";
import {letterNextStep} from "@/domain/letter-next-step";
import { RefreshStatusButton } from "@/components/letters/refresh-status-button";
import { SignPanel } from "@/components/letters/sign-panel";
export function LetterDetailClient({
  id,
  initialData,
}: {
  id: string;
  initialData: Awaited<ReturnType<typeof getWorkflowLetter>>;
}) {
  const params=useSearchParams();const origin=params.get('asal');
  const backTo=origin==='kotak-masuk'?'/kotak-masuk':origin==='kotak-keluar'?'/kotak-keluar':'/surat';
  const [data, setData] =
    useState<Awaited<ReturnType<typeof getWorkflowLetter>>>(initialData);
  useEffect(()=>setData(initialData),[initialData]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [external, setExternal] = useState(false);
  const [previewed, setPreviewed] = useState(false);
  const [applyStamp,setApplyStamp]=useState(false);
  const [confirmSelf,setConfirmSelf]=useState(false);
  const [sendConfirmed,setSendConfirmed]=useState(false);
  const [ccIds,setCcIds]=useState<string[]>([]);
  const [note, setNote] = useState("");
  useEffect(() => { setPreviewed(false); }, [data.letter.current_version_id,data.letter.revision]);
  const reload = useCallback(async () => {
    const result = await getWorkflowLetter(id);
    setData(previous=>JSON.stringify(previous)===JSON.stringify(result)?previous:result);
    window.dispatchEvent(new Event("siadocs:notifications-refresh"));
    return cancellationFeedback(result);
  }, [id]);
  const [approvalAction,setApprovalAction]=useState<string|null>(null);
  async function act(
    fn: () => Promise<{ success: boolean; error?: string }>,
    success: string,
    key?: string,
  ) {
    if (busyRef.current) return;
    busyRef.current=true;
    setBusy(true);
    setApprovalAction(key??null);
    setError("");
    setMsg("");
    try {
      const r = await fn();
      if (!r.success) throw new Error(r.error);
      setMsg(success);
      try {await reload();}catch{setSyncError("Tindakan berhasil. Status terbaru belum dapat dimuat. Gunakan Perbarui status.");}
    } catch (e) {
      setError(e instanceof Error ? e.message : "Proses gagal.");
      void reload().catch(()=>{});
    } finally {
      busyRef.current=false;
      setApprovalAction(null);
      setBusy(false);
    }
  }
  const busyRef=useRef(busy);busyRef.current=busy;
  const [syncError,setSyncError]=useState('');
  useEffect(()=>{
    let active=true;
    const waiting=['IN_REVIEW','READY_TO_ISSUE','NUMBERED'].includes(data.letter.status);
    const stop=startLiveUpdates({poll:waiting,blocked:()=>busyRef.current,onError:()=>setSyncError('Pembaruan otomatis tertunda. Sambungan akan dicoba kembali.'),refresh:async()=>{
      const result=await getWorkflowLetter(id);if(active){setData(previous=>JSON.stringify(previous)===JSON.stringify(result)?previous:result);setSyncError('');}
    }},{window,document,navigator});
    return ()=>{active=false;stop();};
  },[id,data.letter.status,data.letter.review_status]);
  const l = data.letter;
  const v = data.versions.find((v) => v.id === l.current_version_id);
  const editable =
    data.isCreator && ["DRAFT", "REVISION_REQUESTED"].includes(l.status);
  const numberOnlyImport=!!l.number_only_import;
  const combinedSigning=!numberOnlyImport&&!!l.official_sender_id&&l.required_signature_count>0;
  const confirmOwnSignature=combinedSigning&&l.required_signature_count===1&&l.official_sender_id===data.userId&&data.isCreator&&l.status==="READY_TO_ISSUE";
  const creatorApprovalRequired = (l.type?.category==='BILLING'||data.userPosition!=='DIR') && [...(l.mandatory_approver_ids || l.signer_ids || []),...(l.additional_approver_ids || [])].includes(data.userId);
  const activeApproval = data.approvals.find(
    (a) => a.approver_id === data.userId && a.status === "PENDING" && a.version_id===l.current_version_id && a.cycle===l.approval_cycle,
  );
  const signing = data.signatures.find(
    (s) => s.signer_id === data.userId && s.status === "PENDING",
  );
  const [hasLayoutCopy,setHasLayoutCopy]=useState(false);
  useEffect(()=>setHasLayoutCopy(false),[id]);
  const next=letterNextStep(l,{creator:data.isCreator,finalizer:data.canFinalizeOutput,review:false,approval:!!activeApproval,signing:!!signing,sent:!!data.delivery?.dispatch,recipient:data.delivery?.recipientRole==='PRIMARY',received:!!data.delivery?.recipients.find((r:any)=>r.profile_id===data.userId)?.received_at,canDispatch:!!data.delivery?.canDispatch,officialSender:l.official_sender_id===data.userId,canRetryOutput:combinedSigning&&(data.isCreator||!!l.signer_ids?.includes(data.userId)),canConfirmOwnSignature:confirmOwnSignature});
  const pendingSigner = data.signatures.find(s=>s.status==='PENDING')?.signer as unknown as {full_name?:string}|{full_name?:string}[]|undefined;
  const pendingSignerName = Array.isArray(pendingSigner)?pendingSigner[0]?.full_name:pendingSigner?.full_name;
  const waitingName = !data.delivery?.dispatch && !activeApproval && !signing ? (
    data.approvals.find(a=>a.status==='PENDING'&&a.version_id===l.current_version_id&&a.cycle===l.approval_cycle)?.approver?.full_name ||
    pendingSignerName
  ) : null;
  const documentUrl = `/api/letters/${id}/document?areas=1&revision=${l.revision}`;
  return (
    <div className="max-w-6xl w-full space-y-5">
      <Link className="text-brand-red text-sm underline" href={backTo}>
        Kembali ke {origin==='kotak-masuk'?'Kotak Masuk':origin==='kotak-keluar'?'Kotak Keluar':'Surat Saya'}
      </Link>
      <PageHeader title={l.subject} actions={<RefreshStatusButton refresh={reload} disabled={busy}/>}/>
      {cancellationFeedback(data)&&<Card className="p-4 flex flex-wrap gap-3 items-center justify-between" role="status"><p className="font-semibold">{cancellationFeedback(data)}</p>{data.cancellations.length>0&&<a className="text-brand-red underline" href="#cancellation" onClick={()=>{const panel=document.getElementById("cancellation");if(panel instanceof HTMLDetailsElement)panel.open=true;}}>Lihat Pembatalan</a>}</Card>}
      <Card className="border-l-4 border-l-brand-red p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-neutral-600">Langkah berikutnya</p>
            <h2 className="mt-1 font-bold">{next.title}</h2>
            <p className="mt-1 text-sm text-neutral-600">{next.description}</p>
          </div>
          {next.target&&(next.target!=='history'||hasLayoutCopy||data.reviews.length>0||data.approvals.length>0||data.signatures.length>0)&&!(numberOnlyImport&&!editable&&!activeApproval)&&!(data.delivery?.dispatch&&!(data.delivery?.recipientRole==='PRIMARY'&&!data.delivery?.recipients.find((r:{profile_id:string;received_at?:string|null})=>r.profile_id===data.userId)?.received_at))&&
            <a href={`#${next.target}`} onClick={()=>{if(next.target==="history"){const history=document.getElementById("history");if(history instanceof HTMLDetailsElement)history.open=true;}}} className="inline-flex rounded-lg bg-brand-red text-white px-4 py-2 text-sm font-semibold">Buka bagian terkait</a>}
        </div>
      </Card>
      {syncError&&<p role="status" className="text-sm text-amber-800">{syncError}</p>}
      {error && (
        <ActionNotice>
          {error}
        </ActionNotice>
      )}
      {msg && (
        <ActionNotice kind="success">
          {msg}
        </ActionNotice>
      )}
      <Card className="p-5 space-y-3">
        <div className="flex gap-3 flex-wrap items-center">
          <span className="text-sm font-bold rounded-full px-3 py-1 bg-orange-100 text-orange-900">
            {workflowLabel(l)}
          </span>
          <span className="text-sm">{l.type.name}</span>
        </div>
        {waitingName&&<p className="text-sm font-semibold">Menunggu: {waitingName}</p>}
        <dl className="grid sm:grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-neutral-500">Nomor resmi</dt>
            <dd className="font-mono font-bold">
              {l.official_number || data.manualNumber?.official_number || "Belum diterbitkan"}
            </dd>
            {numberOnlyImport && l.official_number && l.status==='NUMBERED' && <Button type="button" size="sm" variant="secondary"
              onClick={async()=>{try{await navigator.clipboard.writeText(l.official_number);setMsg("Nomor surat disalin.");}catch{setError("Nomor belum tersalin. Pilih dan salin nomor di atas.");}}}>
              Salin Nomor Surat
            </Button>}
          </div>
          <div>
            <dt className="text-neutral-500">Tanggal surat</dt>
            <dd>{l.letter_date || "Belum tercatat pada data lama"}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">Pengirim</dt>
            <dd>{data.officialSenderLabel || "Belum tercatat"}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">Penerima</dt>
            <dd>
              {data.officialRecipientLabel ||
                [
                  l.recipient_external_name,
                  l.recipient_external_org,
                  l.recipient_external_address,
                ]
                  .filter(Boolean)
                  .join(", ") || "Belum tercatat"}
            </dd>
          </div>
        </dl>
        <p className="text-sm">
          {numberOnlyImport ? "Arsip sumber · Masukkan nomor resmi pada dokumen asli di luar SIADocs" : <>Pengesahan:{" "}
          {l.required_signature_count === 0
            ? "Tidak memerlukan TTD"
            : `${l.required_signature_count} TTD (${l.signature_mode === "IN_APP" ? "melalui SIADocs" : "tanda tangan basah di luar sistem"})`}</>}
          .
        </p>
        {l.status_reason && (
          <p className="text-sm">Catatan: {l.status_reason}</p>
        )}
        {l.finalized_at && (
          <p className="text-sm font-semibold">
            Dokumen final terkunci sejak{" "}
            {new Date(l.finalized_at).toLocaleString("id-ID", {
              timeZone: "Asia/Jakarta",
            })}{" "}
            WIB.
          </p>
        )}
      </Card>
      {l.type.category==='INTERNAL' && <Card id="delivery" className="p-5 space-y-3 scroll-mt-24">
        <h2 className="font-bold">Pengiriman dan Penerimaan</h2>
        {!data.delivery?.dispatch && <p className="text-sm">Belum dikirim</p>}
        {data.delivery?.dispatch && <>
          <p className="text-sm">Dikirim pada {new Date(data.delivery.dispatch.sent_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB.</p>
          {(data.delivery.recipients as {profile_id:string;recipient_role:string;read_at:string|null;received_at:string|null}[]).map(r=><p key={r.profile_id} className="text-sm">{r.recipient_role==='PRIMARY'?'Penerima utama':'Tembusan'} · {r.read_at?'Dibaca pada '+new Date(r.read_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'Belum dibaca'} · {r.recipient_role==='CC'?'Salinan, tanpa konfirmasi penerimaan utama':r.received_at?'Penerimaan dikonfirmasi':'Belum ada konfirmasi penerimaan'}</p>)}
          <p className="text-xs text-neutral-600">Membuka surat tidak mengonfirmasi penerimaan.</p>
          {data.delivery.recipientRole==='PRIMARY' && !data.delivery.recipients.find((r:any)=>r.profile_id===data.userId)?.received_at && <Button isLoading={busy} onClick={()=>act(()=>receiveInternalLetterAction(data.delivery.dispatch.id),'Penerimaan Anda telah dicatat.')}>Konfirmasi Terima Surat</Button>}
        </>}
        {data.delivery?.canDispatch && l.finalized_at && l.status==='NUMBERED' && !data.delivery.dispatch && <>
          {data.delivery.ccEnabled&&<fieldset className="space-y-1"><legend className="text-sm font-semibold">Tembusan (opsional)</legend>{data.ccOptions.filter(p=>p.id!==l.recipient_user_id).map(p=><label key={p.id} className="flex gap-2 text-sm"><input type="checkbox" checked={ccIds.includes(p.id)} onChange={e=>setCcIds(e.target.checked?[...ccIds,p.id]:ccIds.filter(id=>id!==p.id))}/>{p.full_name}</label>)}</fieldset>}
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={sendConfirmed} onChange={e=>setSendConfirmed(e.target.checked)}/>Saya mengirim dokumen final ini kepada {l.recipient?.full_name||'penerima utama yang tercatat'}. Pengiriman resmi dicatat dan penerima mendapat akses.</label>
          <Button disabled={!sendConfirmed} disabledReason={!sendConfirmed?"Centang konfirmasi pengiriman terlebih dahulu.":undefined} loadingLabel="Mengirim…" isLoading={busy} onClick={()=>act(()=>sendInternalLetterAction(id,ccIds),'Surat resmi telah dikirim. Penerimaan menunggu konfirmasi penerima.')}>Kirim Surat Internal</Button>
        </>}
      </Card>}
      {data.attachments?.length>0&&<Card className="p-5 space-y-2"><h2 className="font-bold">Lampiran</h2>{data.attachments.map(f=><p key={f.id}><a className="text-brand-red underline break-all" href={`/api/letters/${id}/attachments/${f.id}`}>{f.file_name}</a></p>)}</Card>}
      <Card id="preview" className="p-5 space-y-4 scroll-mt-24">
        <h2 className="font-bold">Pratinjau Dokumen</h2>
        {v ? (
          <>
            <DocumentPreview
              url={documentUrl}
              format={v.file_format}
              onLayoutCopy={setHasLayoutCopy}
              onLoaded={() => {setPreviewed(true);void reload().catch(()=>setSyncError("Status pembacaan belum dapat diperbarui. Gunakan Perbarui status."));}}
            />
            {numberOnlyImport ? <a className="text-brand-red underline" href={`/api/letters/${id}/document?download=1`}>Unduh arsip sumber</a> :
            <DocumentDownloads officialFinal={!!l.official_sender_id&&!!l.finalized_at} manualUpload={!!l.manual_number_reservation_id} id={id} current={v}
              unsigned={data.versions.find(version => version.version_kind === 'NUMBERED')}
              signatureCount={l.required_signature_count}
              fullVersionAccess={!!data.delivery?.fullVersionAccess} />}

          </>
        ) : (
          <p className="text-sm text-amber-800">
            Dokumen surat lama belum tersimpan. Pengelola perlu memeriksa
            kelengkapannya; sistem tidak membuat dokumen atau TTD pengganti.
          </p>
        )}
      <div className="flex flex-wrap items-center gap-3">
        {editable && (
          <>
            <Link href={`/surat/${id}/edit`}>
              <Button variant="secondary">Edit / Koreksi Draft</Button>
            </Link>
            {creatorApprovalRequired && <label className="text-sm flex items-start gap-2"><input type="checkbox" checked={confirmSelf} onChange={e=>setConfirmSelf(e.target.checked)}/>Saya mengajukan dan menyetujui versi ini sesuai kewenangan saya. {numberOnlyImport ? "Nomor terbit setelah semua persetujuan terpenuhi." : "Persetujuan pejabat lain, nomor resmi, dan tanda tangan tetap melalui tahapnya."}</label>}
            <Button
              disabled={!previewed} disabledReason={!previewed?"Tunggu pratinjau selesai dimuat, lalu periksa dokumen.":creatorApprovalRequired&&!confirmSelf?"Centang persetujuan sesuai kewenangan Anda sebelum mengajukan.":undefined}
              isLoading={busy} loadingLabel="Mengajukan…"
              onClick={() =>
                act(
                  async () => {
                    if(l.previewed_revision!==l.revision){const checked=await reviewLetterAction(id,"PREVIEW",l.revision);if(!checked.success)return checked;}
                    return reviewLetterAction(id,"SUBMIT",l.revision,undefined,confirmSelf,applyStamp);
                  },
                  "Surat berhasil diajukan sesuai alur kewenangan.",
                )
              }
            >
              {numberOnlyImport ? "Ajukan Nomor" : "Ajukan Surat"}
            </Button>
          </>
        )}
        {combinedSigning&&(confirmOwnSignature||(editable&&l.required_signature_count===2&&l.signer_ids?.includes(data.userId)))&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={applyStamp} onChange={event=>setApplyStamp(event.target.checked)}/>Sertakan stempel perusahaan</label>}
        {confirmOwnSignature&&<Button disabled={!previewed} isLoading={busy} onClick={()=>act(()=>confirmR05OwnSignatureAction(id,l.revision,applyStamp),"Surat ditandatangani dan PDF final siap.")}>Finalisasi &amp; Tanda Tangani</Button>}
        {!numberOnlyImport && data.canFinalizeOutput && !combinedSigning && l.status === "READY_TO_ISSUE" && !(l.official_sender_id&&l.required_signature_count===0) && (
          <Button id="number"
            isLoading={busy}
            onClick={() =>
              act(
                () => issueLetterNumberAction(id),
                l.manual_number_reservation_id ? "Dokumen bernomor siap dilanjutkan." : "Nomor resmi berhasil diterbitkan. Tanggal surat tetap.",
              )
            }
          >
            {l.manual_number_reservation_id ? "Lanjutkan Dokumen Bernomor" : "Terbitkan Nomor Surat"}
          </Button>
        )}
      </div>
      </Card>
      {activeApproval && (
        <Card className="p-5 space-y-4">
          <h2 className="font-bold">
            Keputusan Persetujuan (tahap {activeApproval.step_order})
          </h2>
          <label className="block text-sm" htmlFor="approval-note">
            Catatan / alasan (wajib untuk revisi atau penolakan)
          </label>
          <textarea
            id="approval-note"
            className="w-full border rounded-xl p-3"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {combinedSigning&&l.signer_ids?.includes(data.userId)&&<label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={applyStamp} disabled={busy} onChange={event=>setApplyStamp(event.target.checked)}/>
            Sertakan stempel perusahaan
          </label>}
          <p className="text-sm text-neutral-600">{!previewed?"Tunggu pratinjau dimuat dan periksa dokumen sebelum memberi keputusan.":!note.trim()?"Isi catatan untuk menyimpan komentar, meminta revisi, atau menolak.":"Pilih keputusan sesuai hasil pemeriksaan."}</p>
          <div className="flex flex-wrap items-center gap-3">
            {(
              [
                ["APPROVE", "Setujui"],
                ["COMMENT", "Simpan Catatan"],
                ["REQUEST_REVISION", "Minta Revisi"],
                ["REJECT", "Tolak"],
              ] as const
            ).map(([action, label]) => (
              <Button
                key={action}
                variant={action === "APPROVE" ? "primary" : "secondary"}
                disabled={busy||!previewed||(action!=="APPROVE"&&!note.trim())}
                isLoading={busy&&approvalAction===action}
                onClick={() =>
                  act(
                    () => reviewLetterAction(id, action, l.revision, note,false,applyStamp),
                    "Keputusan tersimpan.",
                    action,
                  )
                }
              >
                {combinedSigning&&action==="APPROVE"?"Setujui & Tanda Tangani":label}
              </Button>
            ))}
          </div>
        </Card>
      )}
      {combinedSigning && l.status==="NUMBERED" && !l.finalized_at && (data.isCreator||l.signer_ids?.includes(data.userId))&&<Card id="signing" className="p-5">
        <Button isLoading={busy} onClick={()=>act(()=>retryR05OutputAction(id),"PDF final siap.")}>Lanjutkan pembuatan PDF final</Button>
      </Card>}
      {signing && !combinedSigning && (
        <Card id="signing" className="p-5 scroll-mt-24">
          <SignPanel
            key={`${l.revision}-${signing.id}`}
            letter={l}
            request={signing}
            onSaved={() => {
              setMsg("Surat berhasil ditandatangani.");
              void reload().catch(()=>setError("Status belum dapat diperbarui. Coba lagi."));
            }}
          />
        </Card>
      )}
      {!numberOnlyImport && data.canFinalizeOutput && !combinedSigning && (l.status === "NUMBERED" || (l.status==="READY_TO_ISSUE"&&l.official_sender_id&&l.required_signature_count===0)) && !l.finalized_at && (
        <Card id="finalize" className="p-5 space-y-4 scroll-mt-24">
          <h2 className="font-bold">Finalisasi</h2>
          <p className="text-sm">
            Periksa dokumen resmi sebelum mengunci. Dokumen final tidak dapat
            diedit melalui alur biasa.
          </p>
          {l.signature_mode === "EXTERNAL" &&
            l.required_signature_count > 0 && (
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={external}
                  onChange={(e) => setExternal(e.target.checked)}
                />
                Saya mengonfirmasi seluruh TTD wajib pada dokumen sudah
                diselesaikan di luar SIADocs. Ini pernyataan pembuat, bukan
                verifikasi TTD oleh sistem.
              </label>
            )}
          <Button
            disabled={
              !previewed ||
              (l.signature_mode === "IN_APP" &&
                l.required_signature_count > 0 &&
                l.signature_status !== "UPLOADED")
            }
            disabledReason={!previewed ? "Tunggu pratinjau selesai dimuat, lalu periksa dokumen." : l.signature_mode==='IN_APP' && l.required_signature_count>0 && l.signature_status!=='UPLOADED' ? "Tunggu seluruh tanda tangan wajib selesai." : l.signature_mode==='EXTERNAL'&&l.required_signature_count>0&&!external ? "Centang konfirmasi bahwa tanda tangan di luar SIADocs telah selesai." : undefined}
            isLoading={busy} loadingLabel="Memfinalisasi…"
            onClick={() =>
              act(
                () => finalizeLetterAction(id, l.revision, external),
                "Dokumen berhasil difinalisasi dan dikunci.",
              )
            }
          >
            Finalisasi dan Kunci Dokumen
          </Button>
        </Card>
      )}
      {(editable || l.status === "NUMBERED" || data.cancellations.length>0) && (
        <details id="cancellation" className="scroll-mt-24" open={data.cancellations.some((r:any)=>r.status==="PENDING"&&r.cancellation_authorizations?.some((a:any)=>a.authorizer_id===data.userId&&!a.decision))||params.get("bagian")==="pembatalan"}><summary className="cursor-pointer text-sm text-neutral-600">Opsi pembatalan surat</summary><Card className="p-5 space-y-3">
          <h2 className="font-bold">Pembatalan Surat</h2>
          <p className="text-sm">
            Nomor resmi tetap disimpan dan tidak dipakai ulang. Surat bernomor
            memerlukan otorisasi kepala unit/delegasi (internal), penandatangan
            (eksternal), atau Senior Manager dan Direktur (tagihan).
          </p>
          <label className="text-sm block" htmlFor="cancel-reason">
            Alasan / catatan pembatalan
          </label>
          <textarea
            id="cancel-reason"
            className="w-full border rounded-xl p-3"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {data.isCreator && (editable || l.status==="NUMBERED") && (
            <Button
              variant="secondary"
              disabledReason={!note.trim()?"Isi alasan pembatalan terlebih dahulu.":undefined}
              isLoading={busy}
              onClick={() =>
                act(
                  () =>
                    cancellationAction(
                      id,
                      editable ? "CANCEL_DRAFT" : "REQUEST",
                      note,
                    ),
                  editable ? "Draf berhasil dibatalkan." : "Permohonan pembatalan berhasil diajukan.",
                )
              }
            >
              {editable ? "Batalkan Draft" : "Ajukan Pembatalan Resmi"}
            </Button>
          )}
          {data.cancellations.map((r: any) => (
            <div className="text-sm space-y-2" key={r.id}>
              <p>
                {displayLabel(r.status)}: {r.reason}
              </p>
              {r.status === "PENDING" &&
                r.cancellation_authorizations?.some(
                  (a: any) => a.authorizer_id === data.userId && !a.decision,
                ) && (
                  <div className="min-w-0 flex flex-wrap gap-3">
                    <Button
                      isLoading={busy}
                      onClick={() =>
                        act(
                          () => cancellationAction(id, "APPROVE", note),
                          "Keputusan otorisasi tersimpan.",
                        )
                      }
                    >
                      Setujui Pembatalan
                    </Button>
                    <Button
                      variant="secondary"
                      isLoading={busy}
                      onClick={() =>
                        act(
                          () => cancellationAction(id, "DECLINE", note),
                          "Penolakan pembatalan tersimpan.",
                        )
                      }
                    >
                      Tolak Pembatalan
                    </Button>
                  </div>
                )}
            </div>
          ))}
        </Card></details>
      )}
      <LetterCommentsPanel letterId={id} context={data.commentContext} onChanged={()=>{void reload().catch(()=>setSyncError("Komentar terkirim. Status tanggapan belum dapat diperbarui."));}}/>
      <OfficialReplyPanel letterId={id} context={data.replyContext}/>
      <DispositionLetterPanel letterId={id} context={data.dispositionContext}/>
      {(hasLayoutCopy || data.reviews.length>0 || data.approvals.length>0 || data.signatures.length>0) && <details id="history" className="rounded-xl border bg-white p-5 space-y-3"><summary className="cursor-pointer font-bold">Riwayat Surat</summary>
        {hasLayoutCopy&&<a className="inline-block text-sm text-brand-red underline" href={`${documentUrl}&original=1&download=1`}>Unduh dokumen sebelum penyesuaian format</a>}
        {data.reviews.map(r => <div key={r.id} className="text-sm border-b pb-2">
          <p>{r.reviewer?.full_name}: {r.status === 'SUPERSEDED' ? 'Dialihkan ke persetujuan' : r.status === 'PASSED' ? 'Lolos pemeriksaan' : r.status === 'REVISION_REQUESTED' ? 'Perlu perbaikan' : 'Menunggu pemeriksaan'}{r.version_id !== l.current_version_id ? ' (pemeriksaan naskah sebelum perubahan dokumen)' : ''}</p>
          {r.decision_note && <p>Catatan: {r.decision_note}</p>}
          {r.comments.map((c: { id: string; note: string }) => <p key={c.id}>Catatan pemeriksa: {c.note}</p>)}
        </div>)}
        {data.approvals.map((a) => (
          <p key={a.id} className="text-sm border-b py-2">
            Pengajuan {a.cycle}, tahap {a.step_order}:{" "}
            {(a.approver as any)?.full_name}: {displayLabel(a.status)}
            {a.version_id!==l.current_version_id && <span className="text-neutral-500"> · {a.cycle===l.approval_cycle && a.version_id===l.approval_plan_version ? "Naskah sebelum penomoran" : "Versi sebelumnya"}</span>}
            {a.decision_note ? ` · ${a.decision_note}` : ""}
            {(a.comments||[]).map((c:any,i:number)=><span key={i} className="block">Catatan: {c.note}</span>)}
            {a.decided_at
              ? ` · ${new Date(a.decided_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB`
              : ""}
          </p>
        ))}
        {data.signatures.map((s) => (
          <p key={s.id} className="text-sm border-b py-2">
            TTD {s.sign_order}: {(s.signer as any)?.full_name} ({displayLabel(s.status)}){" "}
            {s.method === "IMAGE"
              ? "· Gambar tanda tangan"
              : s.method === "WET_UPLOAD"
                ? "· Unggahan tanda tangan basah"
                : ""}
            {s.stamp_included ? " · Dengan stempel" : ""}
            {s.uploaded_at
              ? ` · ${new Date(s.uploaded_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB`
              : ""}
          </p>
        ))}
      </details>}
    </div>
  );
}

"use client";

import { letterFilename } from '@/domain/letter-filename';
import { nameWithPosition } from "@/domain/person-identity";
import {DispositionStatusBanner} from '@/components/letters/disposition-status-banner';
import {startLiveUpdates} from '@/domain/live-updates';
import {ActionNotice} from "@/components/ui/action-notice";
import React,{ useState,useEffect,useRef } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field, Input, Textarea, Select } from "@/components/ui/field";
import {
  getDispositionsAction,
  decideDispositionRequestAction,
  createDispositionAction,
  updateDispositionAction,
  updateDispositionStatusAction,
  DispositionItem,
  DispositionsData,
} from "@/server/actions/dispositions";
const labels: Record<DispositionItem["status"], string> = {
  NEW: "Baru",
  IN_PROGRESS: "Sedang dikerjakan",
  IN_REVIEW: "Menunggu pemeriksaan pemberi",
  REVISION_REQUESTED: "Perlu perbaikan",
  DONE: "Selesai (hasil diterima)",
};
const priorities = { NORMAL: "Biasa", IMPORTANT: "Penting", URGENT: "Segera" };
export function DisposisiClient({
  initialData,
  initialError,
  sourceLetterId,
  selectedTaskId,
}: {
  initialData: DispositionsData;
  initialError?: string;
  sourceLetterId?:string;
  selectedTaskId?:string;
}) {
  type Tab = "PENDING" | "INBOX" | "OUTBOX" | "MONITORING";
  function taskTab(value:DispositionsData,id:string):Tab|undefined {
    if(value.pending.some(d=>d.id===id))return "PENDING";
    if(value.inbox.some(d=>d.id===id))return "INBOX";
    if(value.outbox.some(d=>d.id===id))return "OUTBOX";
    if(value.monitoring?.some(d=>d.id===id))return "MONITORING";
  }
  const [data, setData] = useState(initialData),
    [tab, setTab] = useState<Tab>(
      (selectedTaskId && taskTab(initialData,selectedTaskId)) || (initialData.pending.length ? "PENDING" : initialData.inbox.length ? "INBOX" : initialData.outbox.length ? "OUTBOX" : initialData.monitoring?.length ? "MONITORING" : "PENDING"),
    );
  const source=initialData.availableLetters.find(l=>l.id===sourceLetterId);
  const [show, setShow] = useState(false),
    [editing, setEditing] = useState<DispositionItem | null>(null),
    [selected, setSelected] = useState<DispositionItem | null>(null),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(initialError || "");
  const [messageKind,setMessageKind]=useState<"success"|"error">("error");
  const [subject, setSubject] = useState(source?`Tindak lanjut: ${source.subject}`:""),
    [instruction, setInstruction] = useState(""),
    [recipientId, setRecipient] = useState(""),
    [unit, setUnit] = useState(""),
    [priority, setPriority] = useState<"NORMAL" | "IMPORTANT" | "URGENT">(
      "NORMAL",
    ),
    [dueDate, setDue] = useState(""),
    [requiresLetter, setRequires] = useState(false),
    [letterId, setLetter] = useState(source?.id||"");
  const [attachmentIds,setAttachmentIds]=useState<string[]>([]);
  const [forwarding,setForwarding]=useState<string|null>(null);
  const [forwardTo,setForwardTo]=useState('');
  const [forwardNote,setForwardNote]=useState('');
  const [activeAction,setActiveAction]=useState('');
  function intent(scope:string,payload:unknown){const slot=`siadocs-disp-${scope}`;const value=JSON.stringify(payload);const old=JSON.parse(sessionStorage.getItem(slot)||'null');if(old?.value===value&&old?.key)return old.key as string;const key=crypto.randomUUID();sessionStorage.setItem(slot,JSON.stringify({key,value}));return key;}
  useEffect(()=>{setData(initialData);},[initialData]);
  useEffect(()=>{if(selectedTaskId)document.getElementById(`disposisi-${selectedTaskId}`)?.scrollIntoView({block:'center'});},[selectedTaskId]);
  const busyRef=useRef(false), pauseRefresh=useRef(false);pauseRefresh.current=busy||!!selected||show;
  const [syncError,setSyncError]=useState('');
  const [loadFailed,setLoadFailed]=useState(!!initialError);
  const [needsRefresh,setNeedsRefresh]=useState(false);
  useEffect(()=>{let alive=true;const stop=startLiveUpdates({poll:true,blocked:()=>pauseRefresh.current,onError:()=>{if(alive)setSyncError('Pembaruan disposisi tertunda. Data terakhir tetap ditampilkan.');},refresh:async()=>{const res=await getDispositionsAction(sourceLetterId);if(!res.success)throw new Error(res.error);if(alive){setData(res.data);setLoadFailed(false);setNeedsRefresh(false);setSyncError('');setMessage(previous=>previous===initialError?'':previous);}}}, {window,document,navigator});return()=>{alive=false;stop();};},[sourceLetterId,initialError]);
  const downloadInProgress=useRef(false);
  const [downloading,setDownloading]=useState(false);
  async function downloadResult(task:DispositionItem){
    if(downloadInProgress.current)return;
    downloadInProgress.current=true;
    setDownloading(true);
    setMessage("");
    try{
      const response=await fetch(`/api/dispositions/${task.id}/result`);
      if(!response.ok)throw new Error(response.status===422?(await response.text())||"Hasil disposisi belum dapat diunduh.":"Hasil disposisi belum dapat diunduh.");
      if(!response.headers.get("Content-Type")?.includes("application/pdf"))throw new Error("Berkas PDF belum dapat diunduh. Periksa sesi masuk Anda.");
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement("a");
      link.href=url;
      link.download=letterFilename(task.subject,"PDF",true);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){
      setMessageKind("error");
      setMessage(error instanceof Error?error.message:"Hasil disposisi belum dapat diunduh.");
    }finally{
      downloadInProgress.current=false;
      setDownloading(false);
    }
  }
  async function refresh() {
    const res = await getDispositionsAction(sourceLetterId);
    if (!res.success) throw new Error(res.error);
    setData(res.data);
    setLoadFailed(false);
    setNeedsRefresh(false);
    setSyncError("");
    return res.data;
  }
  async function act(
    d: DispositionItem,
    action: "START" | "SUBMIT" | "ACCEPT" | "RETURN" | "FORWARD",
  ) {
    if(busyRef.current)return;busyRef.current=true;
    setBusy(true);
    setActiveAction(action);
    setMessage("");
    let saved=false;
    const taskNote=action==="FORWARD"?forwardNote:note;
    const target=action==="FORWARD"?forwardTo:undefined;
    try {
      const r = await updateDispositionStatusAction({
        dispositionId: d.id,
        revision: d.revision,
        action,
        note:taskNote,
        recipientId:target,
        operationKey:intent(`action-${d.id}`,{revision:d.revision,action,note:taskNote,target,attachmentIds}),
        attachmentIds,
      });
      if (!r.success) throw new Error(r.error);
      saved=true;
      setSelected(null);
      setForwarding(null);
      setNote("");setAttachmentIds([]);
      await refresh();
      setMessageKind("success");
      setMessage(
        action === "FORWARD" ? "Instruksi diteruskan kepada bawahan langsung."
          : action === "SUBMIT"
          ? "Hasil dikirim kepada pemberi untuk diperiksa."
          : action === "ACCEPT"
            ? d.parentId?"Hasil bawahan diterima. Lanjutkan pengiriman ke pemberi tugas Anda.":"Hasil diterima. Disposisi selesai."
            : action === "RETURN"
              ? "Arahan perbaikan dikirim kepada penerima."
              : "Disposisi mulai dikerjakan.",
      );
    } catch (e) {
      if(saved){setNeedsRefresh(true);setDetailId(undefined);}
      setMessageKind(saved?"success":"error");
      setMessage(saved?"Tindakan berhasil. Status terbaru belum dapat dimuat. Buka kembali halaman disposisi.":e instanceof Error ? e.message : "Proses gagal.");
    } finally {
      busyRef.current=false;
      setBusy(false);
    }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if(busyRef.current)return;
    busyRef.current=true;
    let saved=false;
    setBusy(true);
    setMessage("");
    try {
      const payload={recipientId,subject,instruction,priority,dueDate:dueDate||undefined,requiresLetter,letterId:letterId||undefined};
      const r = editing
        ? await updateDispositionAction({
            dispositionId: editing.id,
            revision: editing.revision,
            operationKey: intent(`edit-${editing.id}`, {revision:editing.revision,...payload}),
            recipientId,
            subject,
            instruction,
            priority,
            dueDate: dueDate || undefined,
            requiresLetter,
          })
        : await createDispositionAction({
            operationKey:intent('create',payload),
            recipientId,
            subject,
            instruction,
            priority,
            dueDate: dueDate || undefined,
            requiresLetter,
            letterId: letterId || undefined,
          });
      if (!r.success) throw new Error(r.error);
      saved=true;
      setShow(false);
      setEditing(null);
      if(!editing){setSubject("");setInstruction("");setLetter("");setRequires(false);sessionStorage.removeItem('siadocs-disp-create');}
      setTab("OUTBOX");
      await refresh();
      setMessageKind("success");
      setMessage(editing?"Perubahan disposisi tersimpan.":"Disposisi dikirim. Penerima dapat membuat surat tindak lanjut dari tugas ini.");
    } catch (e) {
      if(saved){setNeedsRefresh(true);setDetailId(undefined);}
      setMessageKind(saved?"success":"error");
      setMessage(saved?"Perubahan tersimpan. Daftar belum dapat diperbarui; buka ulang halaman disposisi.":e instanceof Error ? e.message : editing?"Gagal memperbarui disposisi.":"Gagal mengirim disposisi.");
    } finally {
      busyRef.current=false;
      setBusy(false);
    }
  }
  function openCreate() {
    setEditing(null);
    setSubject(source?`Tindak lanjut: ${source.subject}`:"");
    setInstruction("");
    setRecipient("");
    setUnit("");
    setPriority("NORMAL");
    setDue("");
    setRequires(false);
    setLetter(source?.id||"");
    setShow(true);
  }
  function openEdit(d:DispositionItem) {
    setEditing(d);
    setSubject(d.subject);
    setInstruction(d.instruction);
    setRecipient(d.recipientId);
    setUnit(data.availableProfiles.find(p=>p.id===d.recipientId)?.unitCode||"");
    setPriority(d.priority);
    setDue(d.dueDate||"");
    setRequires(d.requiresLetter);
    setShow(true);
  }
  const [decision, setDecision] = useState<"APPROVED"|"REJECTED"|"FOLLOW_UP">("APPROVED");
  const [decisionTask, setDecisionTask] = useState<DispositionItem | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [assignee, setAssignee] = useState("");
  const list = tab === "PENDING" ? data.pending : tab === "INBOX" ? data.inbox : tab === "OUTBOX" ? data.outbox : data.monitoring||[];
  const [detailId,setDetailId]=useState(selectedTaskId);
  const [status,setStatus]=useState('');
  useEffect(()=>{if(!detailId)return;const next=taskTab(data,detailId);if(next&&next!==tab){setTab(next);setStatus('');}},[data,detailId,tab]);
  const [search,setSearch]=useState('');
  const listScroll = useRef<number | null>(null);
  const dirtyDetail = Boolean(
    (decisionTask && (decision !== 'APPROVED' || decisionNote.trim() || assignee))
    || (forwarding && (forwardNote.trim() || forwardTo))
    || selected || show
  );
  function closeDetail() {
    if (busyRef.current || busy) return false;
    if (dirtyDetail && !window.confirm('Buang perubahan disposisi yang belum disimpan?')) return false;
    setDetailId(undefined);
    setDecisionTask(null);
    setForwarding(null);
    setSelected(null);
    setShow(false);
    return true;
  }
  useEffect(() => {
    if (detailId || listScroll.current === null) return;
    const listPanel = document.getElementById('disposition-list');
    listPanel?.closest('main')?.scrollTo({ top: listScroll.current });
    listScroll.current = null;
  }, [detailId]);
  function openDetail(id: string) {
    listScroll.current = document.getElementById('disposition-list')?.closest('main')?.scrollTop ?? null;
    setDetailId(id);
  }
  const changeTab=(next:typeof tab)=>{
    if(next===tab||!closeDetail())return;
    listScroll.current=null;
    setTab(next);
    setStatus('');
  };
  const statusLabel=(d:DispositionItem)=>d.archivedReason?'Diarsipkan':d.waitingOnChild?'Menunggu Hasil Bawahan':d.requested&&!d.requestDecision?'Menunggu Persetujuan':d.requestDecision==='APPROVED'?'Disetujui':d.requestDecision==='REJECTED'?'Ditolak':({
    NEW:'Baru',IN_PROGRESS:'Dikerjakan',REVISION_REQUESTED:'Perlu Perbaikan',IN_REVIEW:'Menunggu Pemeriksaan',DONE:'Selesai',
  } as Record<string,string>)[d.status]||'Dalam Proses';
  const query=search.trim().toLocaleLowerCase('id-ID');
  const shown=list.filter(row=>(!status||statusLabel(row)===status)&&(!query||[row.subject,row.letterNumber,row.giverName,row.recipientName].some(value=>value?.toLocaleLowerCase('id-ID').includes(query))));
  const statusVariant=(d:DispositionItem):import('@/components/ui/chip').ChipVariant=>d.archivedReason?'gray':d.waitingOnChild?'amber':d.requested&&!d.requestDecision?'amber':d.requestDecision==='REJECTED'?'red':d.requestDecision==='APPROVED'?'green':d.status==='DONE'?'green':d.status==='IN_REVIEW'?'amber':d.status==='REVISION_REQUESTED'?'red':d.status==='IN_PROGRESS'?'blue':'gray';
  const units = Array.from(
    new Map(
      data.availableProfiles.map((p) => [p.unitCode, p.unitName]),
    ).entries(),
  );
  return (
    <div className="space-y-4">
      <PageHeader title="Disposisi" />
      {selectedTaskId&&![...data.pending,...data.inbox,...data.outbox,...(data.monitoring||[])].some(d=>d.id===selectedTaskId)&&<ActionNotice>Disposisi tidak tersedia untuk akun Anda.</ActionNotice>}
      {message && (
        <ActionNotice kind={messageKind}>
          {message}
        </ActionNotice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant={tab === "PENDING" ? "primary" : "secondary"} size="sm" onClick={()=>changeTab("PENDING")}>Menunggu Persetujuan ({data.pending.length})</Button>
        <Button variant={tab === "INBOX" ? "primary" : "secondary"} size="sm" onClick={()=>changeTab("INBOX")}>Disposisi Masuk ({data.inbox.length})</Button>
        <Button variant={tab === "OUTBOX" ? "primary" : "secondary"} size="sm" onClick={()=>changeTab("OUTBOX")}>Disposisi Keluar ({data.outbox.length})</Button>
        {!!data.monitoring?.length&&<Button variant={tab === "MONITORING" ? "primary" : "secondary"} size="sm" onClick={()=>changeTab("MONITORING")}>Riwayat Permintaan ({data.monitoring.length})</Button>}
      </div>
      {!detailId&&list.length>0&&<>
        <div className="flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Cari disposisi" placeholder="Cari perihal, nomor surat acuan, pemberi atau penerima" value={search} onChange={e=>setSearch(e.target.value)} className="min-w-0 flex-1"/>
        <Select aria-label="Status disposisi" className="w-auto" value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">Semua status</option>
          {[...new Set(list.map(statusLabel))].map(label=><option key={label}>{label}</option>)}
        </Select>
        </div>
        <Card className="overflow-x-auto"><table id="disposition-list" className="w-full min-w-[620px] text-left text-sm">
          <thead className="bg-neutral-100"><tr>{['Perihal','Nomor Surat Acuan',tab==='INBOX'||tab==='MONITORING'?'Pemberi':'Penerima','Status','Aksi'].map(label=><th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr></thead>
          <tbody>{shown.length===0&&<tr><td colSpan={5} className="p-8 text-center text-neutral-500">Tidak ada disposisi yang sesuai pencarian atau status.</td></tr>}{shown.map(row=><tr key={row.id} className="border-t">
            <td className="px-3 py-2 break-words">{row.subject}</td>
            <td className="px-3 py-2">{row.letterNumber||'Belum tersedia'}</td>
            <td className="px-3 py-2">{tab==='INBOX'||tab==='MONITORING'?row.giverName:row.recipientName}</td>
            <td className="px-3 py-2"><Chip variant={statusVariant(row)}>{statusLabel(row)}</Chip></td>
            <td className="px-3 py-2"><Button size="sm" variant="secondary" disabled={needsRefresh||busy} onClick={()=>openDetail(row.id)}>Buka</Button></td>
          </tr>)}</tbody>
        </table></Card>
      </>}
      {detailId&&<Button size="sm" variant="secondary" disabled={busy} onClick={closeDetail}>Kembali ke daftar</Button>}
      {!list.length && !detailId && !decisionTask && !loadFailed && (
        <Card className="p-8 text-center text-sm text-neutral-500">
          Belum ada disposisi pada tab ini.
        </Card>
      )}
      {needsRefresh&&<div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm"><span>Daftar belum mutakhir. Muat ulang sebelum mengambil tindakan berikutnya.</span><Button size="sm" variant="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{await refresh();}catch{setSyncError("Daftar masih belum dapat dimuat. Coba lagi.");}finally{setBusy(false);}}}>Muat ulang daftar</Button></div>}
      {syncError&&<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm">{syncError}</p>}
      {decisionTask && <Card className="p-5">
        <form className="space-y-3" onSubmit={async event=>{
          event.preventDefault();
          if(busyRef.current) return;
          busyRef.current=true;
          setBusy(true);
          let saved=false;
          try {
            const result=await decideDispositionRequestAction({id:decisionTask.id,revision:decisionTask.revision,decision,note:decisionNote,assignee:decision==="FOLLOW_UP"?assignee:undefined});
            if(!result.success) throw new Error(result.error);
            saved=true;
            setDecisionTask(null);
            setMessageKind("success");
            setMessage("Keputusan disposisi tersimpan.");
            const updated=await refresh();
            setTab(taskTab(updated,decisionTask.id)||"OUTBOX");
            setStatus("");
            setDetailId(decisionTask.id);
          } catch(error) {
            if(saved){setNeedsRefresh(true);setDetailId(undefined);setTab('OUTBOX');setStatus('');}
            setMessageKind(saved?"success":"error");
            setMessage(saved?"Keputusan tersimpan. Pembaruan daftar akan dicoba kembali.":error instanceof Error ? error.message : "Keputusan belum berhasil.");
          } finally { busyRef.current=false; setBusy(false); }
        }}>
          <h2 className="font-semibold">{decisionTask.subject}</h2>
          <p className="text-sm">Menunggu keputusan penerima surat.</p>
          {decisionTask.letterId&&<Link className="text-sm text-brand-red underline" href={`/surat/${decisionTask.letterId}`}>
            Lihat surat acuan {decisionTask.letterNumber}
          </Link>}
          <Field label="Keputusan" htmlFor="disposition-decision">
            <Select id="disposition-decision" value={decision} onChange={event=>setDecision(event.target.value as typeof decision)}>
              <option value="APPROVED">Disetujui</option>
              <option value="REJECTED">Ditolak</option>
              <option value="FOLLOW_UP">Perlu Tindak Lanjut</option>
            </Select>
          </Field>
          <Field label={decision==="APPROVED"?"Catatan disposisi":decision==="REJECTED"?"Alasan penolakan":"Instruksi tindak lanjut"} htmlFor="decision-note" required={decision!=="APPROVED"}>
            <Textarea id="decision-note" value={decisionNote} maxLength={5000} required={decision!=="APPROVED"} onChange={event=>setDecisionNote(event.target.value)} />
          </Field>
          {decision==="FOLLOW_UP"&&<Field label="Penanggung jawab" htmlFor="decision-assignee" required>
            <Select id="decision-assignee" value={assignee} required onChange={event=>setAssignee(event.target.value)}>
              <option value="">Pilih penanggung jawab</option>
              {data.availableProfiles.map(profile=><option key={profile.id} value={profile.id}>{nameWithPosition(profile.fullName, profile.roleInfo)}</option>)}
            </Select>
          </Field>}
          <div className="flex gap-2">
            <Button type="submit" isLoading={busy} disabled={busy||(decision!=="APPROVED"&&!decisionNote.trim())||(decision==="FOLLOW_UP"&&!data.availableProfiles.some(person=>person.id===assignee))}>Simpan Keputusan</Button>
            <Button type="button" variant="secondary" disabled={busy} onClick={()=>setDecisionTask(null)}>Batal</Button>
          </div>
        </form>
      </Card>}
      {detailId&&detailId!==selectedTaskId&&!decisionTask&&![...data.pending,...data.inbox,...data.outbox,...(data.monitoring||[])].some(d=>d.id===detailId)&&!loadFailed&&<ActionNotice>Disposisi tidak lagi tersedia. Kembali ke daftar untuk melihat status terbaru.</ActionNotice>}
      {!decisionTask&&list.filter(d=>d.id===detailId).map((d) => (
        <Card id={`disposisi-${d.id}`} key={d.id} className="p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <b>{d.subject}</b>
            <Chip variant={d.priority === "URGENT" ? "red" : "gray"}>
              {priorities[d.priority]}
            </Chip>
          </div>
          {d.requested && !d.requestDecision && !d.archivedReason ? <p>Menunggu keputusan penerima surat.</p>
            : d.requestDecision === "APPROVED" ? <p>Disetujui · Selesai</p>
            : d.requestDecision === "REJECTED" ? <p>Ditolak · Selesai</p>
            : !d.archivedReason && !d.waitingOnChild && <DispositionStatusBanner task={d}/>}
          {d.requestNote && d.requestNote !== d.instruction && <p className="whitespace-pre-wrap text-sm">{d.requestNote}</p>}
          {d.canDecide && <Button size="sm" onClick={() => {
            setDecision("APPROVED"); setDecisionNote(""); setAssignee(""); setDecisionTask(d);
          }}>Berikan Keputusan</Button>}
          {d.requestDecision && !d.archivedReason && d.letterId && <a className="text-sm text-brand-red underline" href={`/api/dispositions/${d.id}/result`} aria-busy={downloading} onClick={event=>{event.preventDefault();void downloadResult(d);}}>Unduh surat dan hasil disposisi</a>}
          <p className="text-sm whitespace-pre-wrap">{d.instruction}</p>
          {d.dueDate&&<p className="text-xs text-neutral-500">Batas waktu: {new Date(d.dueDate+'T00:00:00+07:00').toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})}</p>}
          {d.letterId && (
            <Link
              className="text-sm text-brand-red underline"
              href={`/surat/${d.letterId}`}
            >
              Lihat surat acuan {d.letterNumber}
            </Link>
          )}
          {!d.sourceAccessible&&d.integrated&&<p className="text-xs text-neutral-500">Akses dokumen acuan diperiksa terpisah; penugasan tidak otomatis membukanya.</p>}
          {d.responseLetterId && (
            <div>
              <Link
                className="text-sm text-brand-red underline"
                href={`/surat/${d.responseLetterId}`}
              >
                Buka Surat Tindak Lanjut
                {d.responseLabel ? ` (${d.responseLabel})` : ""}
              </Link>
            </div>
          )}
          {d.followUpNote && (
            <p className="rounded-lg bg-green-50 p-3 text-sm">
              <b>Hasil pekerjaan:</b> {d.followUpNote}
            </p>
          )}
          {d.reviewNote && (
            <p className={`rounded-lg p-3 text-sm ${d.status==='REVISION_REQUESTED'?'bg-amber-50':'bg-neutral-50'}`}>
              <b>{d.status==='REVISION_REQUESTED'?'Perbaikan yang diminta:':'Catatan pemeriksaan terdahulu:'}</b> {d.reviewNote}
            </p>
          )}
          {d.integrated&&<div className="space-y-2 text-sm">
          {d.files.map(f=><p key={f.id}><a className="text-brand-red underline" href={`/api/dispositions/${d.id}/attachments/${f.id}`}>Unduh lampiran hasil: {f.file_name}</a></p>)}
          {tab==='INBOX'&&d.canExecute&&['NEW','IN_PROGRESS','REVISION_REQUESTED'].includes(d.status)&&<label className="block">Tambah lampiran (semua jenis file, maks. 1 MB)<input type="file" className="block w-full min-w-0 max-w-full" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];if(!f)return;setMessage("");setBusy(true);try{const form=new FormData();form.set('file',f);form.set('key',intent(`upload-${d.id}`,{name:f.name,size:f.size,modified:f.lastModified}));const res=await fetch(`/api/dispositions/${d.id}/attachments`,{method:'POST',body:form});const j=await res.json();if(!res.ok)throw new Error(j.error);await refresh();setMessageKind('success');setMessage('Lampiran hasil tersimpan; belum diajukan untuk pemeriksaan.');}catch(err){setMessageKind('error');setMessage(err instanceof Error?err.message:'Unggah gagal.');}finally{setBusy(false);e.target.value='';}}}/></label>}
          {d.submissions.length>0&&<details><summary className="cursor-pointer font-semibold">Riwayat hasil dan pemeriksaan</summary>
          {d.submissions.map(s=><div key={s.id} className="border rounded-xl p-3"><p>Hasil diajukan: {new Date(s.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB: {s.note}</p>{s.decision&&<p>{s.decision.decision==='RETURN'?'Perbaikan diminta':'Diterima / Selesai'}: {s.decision.note||'Hasil diterima'} ({new Date(s.decision.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB)</p>}</div>)}</details>}
          </div>}
          {d.archivedReason&&<p className="text-sm">{d.archivedReason}</p>}
          {d.waitingOnChild&&<div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><p className="font-semibold">Menunggu Hasil Bawahan</p><p className="mt-1">Tindak lanjut telah diteruskan. Pemeriksaan hasil dilanjutkan sesuai urutan disposisi setelah bawahan mengajukan hasil.</p></div>}
          {d.parentId&&[...data.inbox,...data.outbox,...(data.monitoring||[])].some(task=>task.id===d.parentId)&&
            <Link className="text-sm text-brand-red underline" href={'/disposisi?tugas='+d.parentId}>Buka instruksi sebelumnya</Link>}
          {tab==="INBOX"&&d.canForward&&forwarding!==d.id&&<Button size="sm" variant="secondary" disabled={busy}
            onClick={()=>{setForwardTo('');setForwardNote('');setForwarding(d.id);}}>Teruskan Disposisi</Button>}
          {tab==="INBOX"&&d.canForward&&forwarding===d.id&&<div className="space-y-2">
            <Field label="Bawahan langsung" htmlFor="forward-recipient" required>
              <Select id="forward-recipient" value={forwardTo} disabled={busy} onChange={event=>setForwardTo(event.target.value)}>
                <option value="">Pilih penerima</option>
                {data.availableProfiles.map(profile=><option key={profile.id} value={profile.id}>{nameWithPosition(profile.fullName,profile.roleInfo)}</option>)}
              </Select>
            </Field>
            <Field label="Instruksi penerusan" htmlFor="forward-instruction" required>
              <Textarea id="forward-instruction" value={forwardNote} disabled={busy} maxLength={5000} onChange={event=>setForwardNote(event.target.value)}/>
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy||!forwardTo||!forwardNote.trim()} isLoading={busy&&activeAction==="FORWARD"} onClick={()=>act(d,"FORWARD")}>Teruskan Disposisi</Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={()=>setForwarding(null)}>Batal</Button>
            </div>
          </div>}
          <div className="flex flex-wrap gap-2">
            {tab === "INBOX" && d.canExecute &&
              ["NEW", "IN_PROGRESS", "REVISION_REQUESTED"].includes(
                d.status,
              ) && (
                <>
                  {d.status === "NEW" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => act(d, "START")}
                    >
                      Mulai Kerjakan
                    </Button>
                  )}
                  {(!d.responseLetterId ||
                    (!d.responseEditable &&
                      d.status === "REVISION_REQUESTED")) && (
                    <Link
                      className="inline-flex items-center rounded-full bg-brand-red px-4 py-2 text-sm text-white"
                      href={`/surat/buat?disposisi=${d.id}`}
                    >
                      {d.responseLetterId
                        ? "Buat Surat Perbaikan"
                        : "Buat Surat Tindak Lanjut"}
                    </Link>
                  )}
                  {d.responseEditable && (
                    <Link
                      className="inline-flex items-center rounded-full border px-4 py-2 text-sm"
                      href={`/surat/${d.responseLetterId}/edit`}
                    >
                      Lanjutkan Draft Surat
                    </Link>
                  )}
                  <Button
                    size="sm"
                    disabled={busy || ((d.requiresLetter || (d.integrated&&!!d.responseLetterId)) && !d.responseFinal)}
                    disabledReason={(d.requiresLetter || (d.integrated&&!!d.responseLetterId)) && !d.responseFinal ? (d.integrated ? "Surat tindak lanjut belum siap. Selesaikan finalisasi dan pengiriman kepada pemberi disposisi." : "Selesaikan finalisasi surat tindak lanjut terlebih dahulu.") : undefined}
                    onClick={() => {
                      setSelected(d);
                      setNote(d.followUpNote || "");setAttachmentIds(d.files.map(f=>f.id));
                    }}
                  >
                    Kirim Hasil untuk Diperiksa
                  </Button>
                </>
              )}
            {tab === "OUTBOX" && d.canReview && !d.archivedReason && d.status === "IN_REVIEW" && (
              <Button
                size="sm"
                onClick={() => {
                  setSelected(d);
                  setNote("");
                }}
              >
                Periksa Hasil
              </Button>
            )}
            {tab === "OUTBOX" && d.editable && (
              <Button size="sm" variant="secondary" onClick={() => openEdit(d)}>
                Edit Disposisi
              </Button>
            )}
          </div>
        </Card>
      ))}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={
              tab === "INBOX"
                ? "Kirim hasil pekerjaan"
                : "Periksa hasil pekerjaan"
            }
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto space-y-4 rounded-2xl bg-white p-6"
          >
            <h2 className="font-bold">
              {tab === "INBOX"
                ? "Kirim Hasil Pekerjaan"
                : "Periksa Hasil Pekerjaan"}
            </h2>
            <p className="text-sm">{selected.subject}</p>
            {selected.responseLetterId && (
              <Link
                target="_blank"
                className="text-brand-red underline"
                href={`/surat/${selected.responseLetterId}`}
              >
                Buka surat tindak lanjut untuk diperiksa
              </Link>
            )}
            {selected.followUpNote && tab === "OUTBOX" && (
              <p className="text-sm whitespace-pre-wrap">
                Hasil: {selected.followUpNote}
              </p>
            )}
            <Field required={tab === "INBOX"}
              label={
                tab === "INBOX"
                  ? "Catatan hasil pekerjaan"
                  : "Catatan perbaikan (wajib untuk meminta perbaikan)"
              }
            >
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={5000}
              />
            </Field>
            {tab==='INBOX'&&selected.integrated&&selected.files.length>0&&<fieldset className="text-sm"><legend>Lampiran yang disertakan pada pengajuan ini</legend>{selected.files.map(f=><label key={f.id} className="block"><input type="checkbox" checked={attachmentIds.includes(f.id)} onChange={e=>setAttachmentIds(ids=>e.target.checked?[...ids,f.id]:ids.filter(id=>id!==f.id))}/> {f.file_name}</label>)}</fieldset>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setSelected(null)}
              >
                Tutup
              </Button>
              {tab === "INBOX" ? (
                <Button
                  disabledReason={!note.trim()?"Isi catatan hasil pekerjaan terlebih dahulu.":undefined}
                  disabled={busy} isLoading={busy&&activeAction==="SUBMIT"} loadingLabel="Mengirim hasil…"
                  onClick={() => act(selected, "SUBMIT")}
                >
                  Kirim kepada Pemberi
                </Button>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    disabled={busy || !note.trim()} disabledReason={!note.trim()?"Isi catatan perbaikan untuk mengaktifkan tombol Minta Perbaikan.":undefined}
                    onClick={() => act(selected, "RETURN")}
                  >
                    Minta Perbaikan
                  </Button>
                  <Button
                    disabled={busy} isLoading={busy&&activeAction==="ACCEPT"}
                    onClick={() => act(selected, "ACCEPT")}
                  >
                    {selected.parentId?"Terima Hasil Bawahan":"Terima Hasil dan Selesaikan"}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {show && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={create}
            role="dialog"
            aria-modal="true"
            aria-label={editing?"Edit disposisi":"Buat disposisi"}
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-6"
          >
            <h2 className="font-bold">{editing?"Edit Disposisi":"Buat Disposisi"}</h2>
            <Field label="Perihal" required>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                maxLength={250}
              />
            </Field>
            <Field label="Unit penerima">
              <Select
                value={unit}
                onChange={(e) => {
                  setUnit(e.target.value);
                  setRecipient("");
                }}
              >
                <option value="">Semua unit</option>
                {units.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Penerima" required>
              <Select
                value={recipientId}
                onChange={(e) => setRecipient(e.target.value)}
                required
              >
                <option value="">Pilih penerima</option>
                {editing && !data.availableProfiles.some(p=>p.id===editing.recipientId) && <option value={editing.recipientId}>{editing.recipientName} (Penerima saat ini)</option>}
                {data.availableProfiles
                  .filter((p) => !unit || p.unitCode === unit)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {nameWithPosition(p.fullName, p.roleInfo)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Arahan pekerjaan" required>
              <Textarea
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                required
                maxLength={5000}
              />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Prioritas">
                <Select
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as typeof priority)
                  }
                >
                  {Object.entries(priorities).map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Batas waktu">
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDue(e.target.value)}
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={requiresLetter}
                onChange={(e) => setRequires(e.target.checked)}
              />
              Wajib membuat surat tindak lanjut
            </label>
            {!editing&&<Field label="Surat acuan (opsional)">
              <Select
                value={letterId}
                onChange={(e) => setLetter(e.target.value)}
              >
                <option value="">Tanpa surat acuan</option>
                {data.availableLetters.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.subject} ({l.officialNumber}, {l.status})
                  </option>
                ))}
              </Select>
            </Field>}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => setShow(false)}
              >
                Batal
              </Button>
              <Button type="submit" isLoading={busy}>
                {editing?"Simpan Perubahan":"Kirim Disposisi"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

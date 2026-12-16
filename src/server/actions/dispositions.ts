"use server";
import { dispositionIdentity } from "@/domain/disposition-identity";
import { dispositionVisibility } from "@/domain/disposition-visibility";

import { displayPositionTitle } from "@/domain/person-identity";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/server/auth";
import { peopleOptions } from "@/server/letter-workflow";
import { workflowLabel } from "@/domain/workflow";
import { revalidatePath } from "next/cache";

export interface CreateDispositionInput {
  operationKey?: string;
  recipientId: string;
  letterId?: string;
  subject: string;
  instruction: string;
  priority: "NORMAL" | "IMPORTANT" | "URGENT";
  dueDate?: string;
  requiresLetter: boolean;
}
export interface UpdateDispositionInput extends Omit<CreateDispositionInput, "letterId"> {
  dispositionId: string;
  revision: number;
}
export interface DispositionItem {
  id: string;
  revision: number;
  subject: string;
  instruction: string;
  priority: "NORMAL" | "IMPORTANT" | "URGENT";
  status: "NEW" | "IN_PROGRESS" | "IN_REVIEW" | "REVISION_REQUESTED" | "DONE";
  requiresLetter: boolean;
  letterId?: string;
  recipientId: string;
  editable: boolean;
  requested: boolean;
  requestDecision?: "APPROVED" | "REJECTED" | "FOLLOW_UP";
  requestNote?: string;
  canDecide: boolean;
  canExecute?: boolean;
  canForward?: boolean;
  waitingOnChild?: boolean;
  archivedReason?: string;
  parentId?: string;
  letterNumber?: string;
  responseLetterId?: string;
  responseLabel?: string;
  responseEditable: boolean;
  responseFinal: boolean;
  integrated: boolean;
  sourceAccessible: boolean;
  files: Array<{id:string;file_name:string;created_at:string}>;
  submissions: Array<{id:string;note:string;created_at:string;result_letter_id:string|null;decision?:{decision:string;note:string|null;created_at:string}}>;

  giverName: string;
  recipientName: string;
  dueDate?: string;
  followUpNote?: string;
  reviewNote?: string;
  createdAt: string;
}
export interface DispositionsData {
  pending: DispositionItem[];
  monitoring?: DispositionItem[];
  inbox: DispositionItem[];
  outbox: DispositionItem[];
  availableLetters: Array<{
    id: string;
    officialNumber: string;
    subject: string;
    status: string;
  }>;
  availableProfiles: Array<{
    id: string;
    fullName: string;
    unitCode: string;
    unitName: string;
    roleInfo: string;
  }>;
  canCreateDisposition: boolean;
  canReceiveDisposition: boolean;
}
function itemRecipientName(d: {
  request_decision?: string|null;
  requester_id?: string|null;
  letter?: {officialSender?: {full_name?:string|null}|null}|null;
},fallback:string):string {
  return d.requester_id && d.request_decision && d.request_decision!=='FOLLOW_UP'
    ? d.letter?.officialSender?.full_name || 'Pengirim resmi'
    : fallback;
}
export async function getDispositionsAction(sourceLetterId?:string): Promise<{
  success: boolean;
  data: DispositionsData;
  error?: string;
}> {
  const empty: DispositionsData = {
    pending: [],
    inbox: [],
    outbox: [],
    availableLetters: [],
    availableProfiles: [],
    canCreateDisposition: false,
    canReceiveDisposition: true,
  };
  try {
    const user = await requireUser();
    const db = await createClient();
    const [opts,reports]=await Promise.all([
      peopleOptions(),createAdminClient().rpc('disposition_direct_reports',{p_actor:user.id}),
    ]);
    if(reports.error)throw new Error('Hubungan bawahan langsung belum dapat diambil.');
    const directIds=new Set((reports.data||[]).map((row:{profile_id:string})=>row.profile_id));
    const canCreate = (user.position?.level || 0) > 1;
    const [{ data: disps, error }, { data: letters, error: le }] =
      await Promise.all([
        db
          .from("dispositions")
          .select(
            "*,giver:profiles!giver_id(full_name),recipient:profiles!recipient_id(full_name),letter:letters!dispositions_letter_id_fkey(official_number,recipient_user_id,officialRecipient:profiles!letters_recipient_user_id_fkey(full_name),officialSender:profiles!letters_official_sender_id_fkey(full_name)),response:letters!dispositions_response_letter_id_fkey(id,status,signature_status,finalized_at)",
          )
          .or(`giver_id.eq.${user.id},recipient_id.eq.${user.id},requester_id.eq.${user.id},decision_receiver_id.eq.${user.id}`)
          .order("created_at", { ascending: false }),
        db.rpc('list_disposition_sources',{p_letter:sourceLetterId||null}),
      ]);
    if (error || le)
      throw new Error("Gagal memuat disposisi. Silakan coba lagi.");
    const [{data:files,error:fe},{data:submissions,error:se}]=await Promise.all([
      db.from('disposition_result_files').select('id,disposition_id,file_name,created_at').order('created_at'),
      db.from('disposition_submissions').select('id,disposition_id,submitted_by,note,created_at,result_letter_id,decisions:disposition_decisions(decision,note,created_at)').order('created_at'),
    ]);
    if(fe||se)throw new Error('Riwayat hasil disposisi belum dapat diambil.');
    // Audit is read only for disposition IDs already scoped by the caller's RLS.
    // Historical submissions sometimes predate disposition_submissions; the
    // append-only audit action is evidence of who sent the actual result.
    const ids=(disps||[]).map(d=>d.id);
    const {data:auditActions,error:ae}=ids.length
      ? await createAdminClient().from('audit_logs')
          .select('entity_id,actor_id,action')
          .eq('entity_type','dispositions')
          .in('entity_id',ids)
          .in('action',['DISPOSITION_SUBMIT','DISPOSITION_RETURN','DISPOSITION_ACCEPT','DISPOSITION_FORWARD'])
      : {data:[],error:null};
    if(ae)throw new Error('Riwayat tindakan disposisi belum dapat diambil.');
    const resultIds=(disps||[]).map((d:any)=>d.response_letter_id).filter(Boolean);
    const {data:sentResults,error:sre}=resultIds.length?await db.from('internal_dispatches').select('letter_id,primary_recipient_id').in('letter_id',resultIds):{data:[],error:null};
    if(sre)throw new Error('Bukti pengiriman surat hasil belum dapat diambil.');
    const items = (disps || []).map(
      (d: any): DispositionItem => {
       const identity = dispositionIdentity(d,user.id);
       return {
        id: d.id,
        revision: d.revision,
        recipientId: d.recipient_id,
        requested: !!d.requester_id,
        requestDecision: d.request_decision,
        requestNote: d.request_note,
        canExecute: identity.task && d.recipient_id===user.id && !d.archived_reason && !d.waiting_on_child,
        canForward: d.recipient_id===user.id && !d.archived_reason && !!d.source_dispatch_id && !d.response_letter_id
          && (!d.requester_id || d.request_decision==='FOLLOW_UP') && ['NEW','IN_PROGRESS','REVISION_REQUESTED'].includes(d.status)
          && directIds.size>0 && !(disps||[]).some(child=>child.parent_disposition_id===d.id),
        waitingOnChild:d.waiting_on_child,
        archivedReason:d.archived_reason,
        parentId:d.parent_disposition_id,
        canDecide: identity.canDecide,
        editable: !d.archived_reason && !d.parent_disposition_id && !d.requester_id && d.giver_id === user.id && d.status === "NEW" && !d.response_letter_id && !d.submitted_at && !(submissions||[]).some(s=>s.disposition_id===d.id),
        subject: d.subject,
        instruction: d.instruction,
        priority: d.priority,
        status: d.status,
        requiresLetter: d.requires_letter,
        letterId: d.letter?.official_number?d.letter_id:undefined,
        sourceAccessible:!!d.letter,
        integrated:!!d.source_dispatch_id,
        files:(files||[]).filter(f=>f.disposition_id===d.id),
        submissions:(submissions||[]).filter(s=>s.disposition_id===d.id).map(s=>({...s,decision:(s.decisions as any[])?.[0]})),
        letterNumber: d.letter?.official_number,
        responseLetterId: d.response?.id,
        responseLabel: d.response ? workflowLabel(d.response) : undefined,
        responseEditable:
          !!d.response &&
          ["DRAFT", "REVISION_REQUESTED"].includes(d.response.status),
        responseFinal:
          !!d.response?.finalized_at && d.response?.status === "NUMBERED" && (!d.source_dispatch_id||!!sentResults?.some(s=>s.letter_id===d.response_letter_id&&s.primary_recipient_id===d.giver_id)),
        giverName: d.giver?.full_name || "Pemberi",
        recipientName: itemRecipientName(d, identity.recipientName),
        dueDate: d.due_date,
        followUpNote: d.follow_up_note,
        reviewNote: d.review_note,
        createdAt: d.created_at,
       };
      },
    );
    const recipients=opts.people.filter(p=>directIds.has(p.id));
    const routing = items.map((item,i) => {
      const d=disps![i];
      const hasSubmittedResult=(submissions||[]).some(s=>s.disposition_id===d.id)
        || (auditActions||[]).some(a=>a.entity_id===d.id && a.action==='DISPOSITION_SUBMIT');
      const resultSentByViewer=(submissions||[]).some(s=>s.disposition_id===d.id && s.submitted_by===user.id)
        || (auditActions||[]).some(a=>a.entity_id===d.id && a.action==='DISPOSITION_SUBMIT' && a.actor_id===user.id);
      return dispositionVisibility({
        requested:item.requested,decision:item.requestDecision,
        giverId:d.giver_id,recipientId:d.recipient_id,decisionReceiverId:d.decision_receiver_id,canDecide:item.canDecide,
        archived:!!item.archivedReason,completed:d.status==='DONE',hasSubmittedResult,resultSentByViewer,
      },user.id);
    });
    return {
      success: true,
      data: {
        pending:items.filter((_,i)=>routing[i]?.pending),
        monitoring:items.filter((item,i)=>!!item.requestDecision && (disps![i].requester_id===user.id || disps![i].giver_id===user.id) && !item.canExecute),
        inbox:items.filter((_,i)=>routing[i]?.inbox).map(item=>{
          const d=disps!.find(row=>row.id===item.id)!;
          const hasSubmittedResult=(submissions||[]).some(s=>s.disposition_id===d.id)
            || (auditActions||[]).some(a=>a.entity_id===d.id && a.action==='DISPOSITION_SUBMIT');
          return d.giver_id===user.id && hasSubmittedResult
            ? {...item,giverName:d.recipient?.full_name||item.recipientName}
            : item;
        }),
        outbox:items.filter((_,i)=>routing[i]?.outbox).map(item=>{
          const d=disps!.find(row=>row.id===item.id)!;
          return d.recipient_id===user.id && d.giver_id!==user.id
            ? {...item,recipientName:d.giver?.full_name||item.giverName}
            : item;
        }),
        availableLetters: (letters || []).map((l:any) => ({
          id: l.id,
          officialNumber: l.official_number || "Belum bernomor",
          subject: l.subject,
          status: workflowLabel(l),
        })),
        availableProfiles: recipients.map((p) => ({
          id: p.id,
          fullName: p.name,
          unitCode: p.unit,
          unitName: p.unitName,
          roleInfo:
            p.position === "SM" ? displayPositionTitle(p.title, p.position) : [p.title, p.unitName].filter(Boolean).join(" / "),
        })),
        canCreateDisposition: canCreate,
        canReceiveDisposition: user.position?.code !== "DIR",
      },
    };
  } catch (e) {
    return {
      success: false,
      data: empty,
      error: e instanceof Error ? e.message : "Gagal memuat disposisi.",
    };
  }
}
export async function decideDispositionRequestAction(input: {
  id: string; revision: number; decision: "APPROVED" | "REJECTED" | "FOLLOW_UP"; note: string; assignee?: string;
}) {
  try {
    const user = await requireUser();
    const { error } = await createAdminClient().rpc("decide_disposition_request", {
      p_actor: user.id, p_id: input.id, p_revision: input.revision, p_decision: input.decision,
      p_note: input.note, p_assignee: input.assignee || null,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/disposisi");
    revalidatePath("/surat/[id]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Keputusan belum dapat disimpan." };
  }
}
export async function createDispositionAction(input: CreateDispositionInput) {
  try {
    const user = await requireUser();
    const { data, error } = await createAdminClient().rpc(
      "disposition_workflow",
      { p_actor: user.id, p_action: "CREATE", p_data: input },
    );
    if (error) throw new Error(error.message);
    revalidatePath("/disposisi");revalidatePath("/surat/[id]","page");
    return { success: true, dispositionId: data as string };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Gagal mengirim disposisi.",
    };
  }
}
export async function updateDispositionAction(input: UpdateDispositionInput) {
  try {
    const user = await requireUser();
    const { error } = await createAdminClient().rpc("disposition_workflow", {
      p_actor: user.id,
      p_action: "EDIT",
      p_id: input.dispositionId,
      p_revision: input.revision,
      p_data: {
        operationKey: input.operationKey,
        recipientId: input.recipientId,
        subject: input.subject,
        instruction: input.instruction,
        priority: input.priority,
        dueDate: input.dueDate || null,
        requiresLetter: input.requiresLetter,
      },
    });
    if (error) throw new Error(error.message);
    revalidatePath("/disposisi");revalidatePath("/surat/[id]","page");
    return { success: true };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Gagal memperbarui disposisi.",
    };
  }
}
export async function updateDispositionStatusAction(input: {
  dispositionId: string;
  revision: number;
  action: "START" | "SUBMIT" | "ACCEPT" | "RETURN" | "FORWARD";
  recipientId?:string;
  note?: string;
  operationKey?:string;
  attachmentIds?:string[];
}) {
  try {
    const user = await requireUser();
    const { error } = await createAdminClient().rpc("disposition_workflow", {
      p_actor: user.id,
      p_action: input.action,
      p_id: input.dispositionId,
      p_revision: input.revision,
      p_data: { recipientId:input.recipientId,note: input.note || "",operationKey:input.operationKey,attachmentIds:input.attachmentIds||[] },
    });
    if (error) throw new Error(error.message);
    revalidatePath("/disposisi");revalidatePath("/surat/[id]","page");
    return { success: true };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Gagal memperbarui disposisi.",
    };
  }
}

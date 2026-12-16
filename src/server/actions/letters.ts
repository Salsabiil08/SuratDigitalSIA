"use server";
import { requireUser } from "@/server/auth";
import { createClient } from "@/lib/supabase/server";
import { workflowLabel } from "@/domain/workflow";
export interface LetterItemData {
  id: string;
  numberOnly?: boolean;
  officialNumber: string | null;
  subject: string;
  recipientText: string;
  typeName: string;
  typeCategory: string;
  status: any;
  signatureStatus: any;
  createdAt: string;
  workflowStatus: string;
}
export async function getLettersAction(dashboardStatus?: string): Promise<LetterItemData[]> {
  const user = await requireUser();
  const db=await createClient();
  let query = db
    .from("letters")
    .select(
      "*,letter_types(name,category),recipient:profiles!letters_recipient_user_id_fkey(full_name)",
    )
    .order("created_at", { ascending: false });
  if (dashboardStatus === "DRAFT") {
    query = query.eq("status", "DRAFT").or(`creator_id.eq.${user.id},official_sender_id.eq.${user.id}`);
  } else if (dashboardStatus === "NUMBERED") query = query.eq("status", "NUMBERED");
  else if (dashboardStatus === "WAITING_SIGNATURE") query = query.eq("signature_status", "WAITING");
  else query = query.or(`creator_id.eq.${user.id},official_sender_id.eq.${user.id}`);
  const {data,error} = await query;
  if (error) throw new Error(error.message);
  const letters:LetterItemData[]=(data || []).map((l: any) => ({
    id: l.id,
    officialNumber: l.official_number,
    subject: l.subject,
    recipientText:
      l.recipient?.full_name ||
      [l.recipient_external_name, l.recipient_external_org]
        .filter(Boolean)
        .join(", "),
    typeName: l.letter_types?.name || "",
    typeCategory: l.letter_types?.category || "",
    status: l.status,
    signatureStatus: l.signature_status,
    createdAt: l.created_at,
    workflowStatus: workflowLabel(l),
  }));
  if(dashboardStatus==='DRAFT'||dashboardStatus==='WAITING_SIGNATURE')return letters;
  let numbers=db.from('manual_number_reservations')
    .select('id,official_number,subject,recipient_name,status,created_at,type:letter_types!manual_number_reservations_letter_type_id_fkey(name,category)')
    .eq('owner_id',user.id).eq('standalone',true);
  if(dashboardStatus==='NUMBERED')numbers=numbers.eq('status','COMPLETED');
  const standalone=await numbers.order('created_at',{ascending:false});
  if(standalone.error)throw new Error(standalone.error.message);
  const records:LetterItemData[]=(standalone.data||[]).map((r:any)=>({
    id:r.id,numberOnly:true,officialNumber:r.official_number,subject:r.subject,recipientText:r.recipient_name||'',
    typeName:r.type?.name||'',typeCategory:r.type?.category||'',status:r.status==='CANCELLED'?'CANCELLED':'NUMBERED',
    signatureStatus:'NOT_REQUIRED',createdAt:r.created_at,workflowStatus:r.status==='CANCELLED'?'Nomor Batal':'Nomor Aktif',
  }));
  return [...letters,...records].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}

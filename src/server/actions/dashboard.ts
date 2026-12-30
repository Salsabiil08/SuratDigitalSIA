'use server';

import { createClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/server/auth';

export interface ActionItem {
  id: string;
  kind: 'DISPOSISI' | 'SURAT' | 'PENGESAHAN';
  subject: string;
  typeName: string;
  status: string;
  officialNumber?: string | null;
  recipientText: string;
  link: string;
}

export interface DashboardMetrics {
  draftCount: number;
  numberedCount: number;
  waitingSignatureCount: number;
  activeDispositionsCount: number;
  pendingActions: ActionItem[];
  error?: string;
}

export async function getDashboardDataAction(): Promise<DashboardMetrics> {
  const supabase = await createClient();
  const user = await getCurrentUser();
  if(!user) return {draftCount:0,numberedCount:0,waitingSignatureCount:0,activeDispositionsCount:0,pendingActions:[]};
  const currentUserId = user.id;

  try {
    // 1. Ambil hitungan status surat
    const { count: draftCount } = await supabase
      .from('letters')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'DRAFT');

    const { count: numberedCount } = await supabase
      .from('letters')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'NUMBERED');

    const { count: standaloneCount }=await supabase.from('manual_number_reservations').select('id',{count:'exact',head:true}).eq('standalone',true).eq('status','COMPLETED');
    const { count: waitingSignatureCount } = await supabase
      .from('letters')
      .select('*', { count: 'exact', head: true })
      .eq('signature_status', 'WAITING');

    const { count: activeDispositionsCount } = await supabase
      .from('dispositions')
      .select('*', { count: 'exact', head: true })
      .is('archived_reason',null)
      .in('status', ['NEW', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUESTED']);

    // 2. Ambil hal-hal yang Perlu Tindakan:
    // Bagi Staf & Pegawai: Disposisi Masuk yang belum diselesaikan
    const { data: userDispositions,error: dispositionError } = await supabase
      .from('dispositions')
      .select(`
        id,
        subject,
        instruction,
        priority,
        status,
        requester_id,
        request_decision,
        giver:profiles!giver_id (full_name)
      `)
       .is('archived_reason',null).eq('waiting_on_child',false)
      .or(`and(recipient_id.eq.${currentUserId},status.in.(NEW,IN_PROGRESS,REVISION_REQUESTED),or(requester_id.is.null,request_decision.eq.FOLLOW_UP)),and(giver_id.eq.${currentUserId},status.eq.IN_REVIEW),and(giver_id.eq.${currentUserId},requester_id.not.is.null,request_decision.is.null)`)
      .order('created_at', { ascending: false })
      .limit(5);

    // Draf surat pribadi yang belum terbit
    const { data: userDrafts,error: draftError } = await supabase
      .from('letters')
      .select(`
        id,
        subject,
        status,
        official_number,
        recipient_external_name,
        letter_types (name)
      `)
      .eq('creator_id', currentUserId)
      .in('status', ['DRAFT','REVISION_REQUESTED'])
      .order('created_at', { ascending: false })
      .limit(3);

    // Hanya penugasan tanda tangan akun ini, bukan semua surat yang dapat dibaca.
    const {data: waitingSigs,error: signatureError}=await supabase
      .from('signature_requests')
      .select('letter_id,letter:letters!signature_requests_letter_id_fkey(id,subject,official_number,recipient_external_name,letter_types(name))')
      .eq('signer_id',currentUserId).eq('status','PENDING').limit(3);


    const pendingActions: ActionItem[] = [];

    // Prioritaskan instruksi disposisi dari pimpinan untuk staf
    (userDispositions || []).forEach((d: any) => {
      pendingActions.push({
        id: d.id,
        kind: 'DISPOSISI',
        subject: d.subject,
        typeName: 'Disposisi',
        status: d.requester_id && !d.request_decision ? 'Menunggu Keputusan' : d.status === 'IN_REVIEW' ? 'Periksa Hasil Pekerjaan' : d.status === 'REVISION_REQUESTED' ? 'Perlu Perbaikan' : d.status === 'NEW' ? 'Perlu Dikerjakan' : 'Sedang Dikerjakan',
        officialNumber: d.giver?.full_name ? `Dari: ${d.giver.full_name}` : 'Instruksi Pimpinan',
        recipientText: d.instruction,
        link: `/disposisi?tugas=${d.id}`,
      });
    });

    // Draf surat
    (userDrafts || []).forEach((l: any) => {
      pendingActions.push({
        id: l.id,
        kind: 'SURAT',
        subject: l.subject,
        typeName: l.letter_types?.name || 'Surat Dinas',
        status: l.status==='REVISION_REQUESTED'?'Perbaiki surat':'Lanjutkan draft',
        officialNumber: 'Draft',
        recipientText: l.recipient_external_name || 'Internal SIA',
        link: `/surat/${l.id}`,
      });
    });

    // Pengesahan
    (waitingSigs || []).forEach((request: any) => {
      const l=request.letter;
      if(!l)return;
      pendingActions.push({
        id: l.id,
        kind: 'PENGESAHAN',
        subject: l.subject,
        typeName: l.letter_types?.name || 'Surat Dinas',
        status: 'Menunggu Pengesahan TTD',
        officialNumber: l.official_number,
        recipientText: l.recipient_external_name || 'Internal SIA',
        link: `/surat/${l.id}`,
      });
    });

    return {
      draftCount: draftCount || 0,
      numberedCount: (numberedCount || 0)+(standaloneCount||0),
      waitingSignatureCount: waitingSignatureCount || 0,
      activeDispositionsCount: activeDispositionsCount || 0,
      pendingActions,
      error:signatureError||dispositionError||draftError?"Sebagian daftar tugas belum dapat dimuat. Buka menu terkait atau muat ulang Dashboard.":undefined,
    };
  } catch (err) {
    return {
      draftCount: 0,
      numberedCount: 0,
      waitingSignatureCount: 0,
      activeDispositionsCount: 0,
      pendingActions: [],
      error:"Dashboard belum dapat dimuat. Silakan muat ulang halaman.",
    };
  }
}

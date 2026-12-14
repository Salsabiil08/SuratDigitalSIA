import { NextResponse } from 'next/server';

import { requireUser } from '@/server/auth';
import { getLetterhead } from '@/server/letterhead';

export async function GET(request:Request) {
  try {
    await requireUser();
    const requested=new URL(request.url).searchParams.get('jenis')||'IN';
    const code=['IN','KRE','Tag'].includes(requested)?requested:'IN';
    const variant=new URL(request.url).searchParams.get('variant')==='WITH_DISPOSITION'&&code==='IN'?'WITH_DISPOSITION':'STANDARD';
    const docxBuffer=await getLetterhead(code,variant);

    return new NextResponse(new Uint8Array(docxBuffer.bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Cache-Control':'private, no-store',
        'Content-Disposition': 'attachment; filename="KOP_SURAT_RESMI_PT_SEMEN_INDONESIA_ACEH.docx"',
      },
    });
  } catch (error) {
    console.error('Gagal mengunduh template kop surat docx:', error);
    return new NextResponse(error instanceof Error ? error.message : 'Gagal membuat berkas Word kop surat', { status: 500 });
  }
}

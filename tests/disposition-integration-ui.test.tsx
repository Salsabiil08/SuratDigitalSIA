import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
vi.mock('@/server/actions/dispositions',()=>({createDispositionAction:vi.fn(),updateDispositionStatusAction:vi.fn(),getDispositionsAction:vi.fn()}));
import {DispositionLetterPanel} from '../src/components/letters/disposition-letter-panel';
import {DisposisiClient} from '../src/app/(dashboard)/disposisi/disposisi-client';
import type {DispositionsData,DispositionItem} from '../src/server/actions/dispositions';
const task:DispositionItem={id:'task',revision:1,subject:'Tugas sah',instruction:'Siapkan hasil',priority:'NORMAL',status:'IN_PROGRESS',requiresLetter:true,recipientId:'recipient',editable:false,requested:false,canDecide:false,canExecute:true,responseLetterId:'result',responseLabel:'Draft',responseEditable:true,responseFinal:false,integrated:true,sourceAccessible:false,files:[],submissions:[],giverName:'Pemberi',recipientName:'Pelaksana',createdAt:'2026-11-18T01:00:00Z'};
const data:DispositionsData={pending:[],inbox:[task],outbox:[],availableLetters:[],availableProfiles:[],canCreateDisposition:false,canReceiveDisposition:true};
it('menjelaskan syarat legacy tanpa menambahkan kewajiban pengiriman baru',()=>{const html=renderToStaticMarkup(<DisposisiClient selectedTaskId="task" initialData={{...data,inbox:[{...task,integrated:false}]}}/>);expect(html).toContain('Selesaikan finalisasi surat tindak lanjut terlebih dahulu.');expect(html).not.toContain('Selesaikan finalisasi dan pengiriman kepada pemberi disposisi.');});
it('tindakan sumber hanya jika server menyatakan kewenangan; navigasi tidak memberi akses baru',()=>{const context={canCreate:true,tasks:[{id:'task',subject:'Arahan',status:'NEW',isResult:false}],links:[]};const html=renderToStaticMarkup(<DispositionLetterPanel letterId="source" context={context}/>);expect(html).toContain('Buat Disposisi');expect(html).toContain('/disposisi?surat=source');expect(html).toContain('/disposisi?tugas=task');expect(html).toContain('<details');expect(renderToStaticMarkup(<DispositionLetterPanel letterId="x" context={{canCreate:false,tasks:[],links:[]}}/>)).toBe('');});
it('draf hasil menahan pengajuan dan relasi tidak membuat tautan acuan privat',()=>{const html=renderToStaticMarkup(<DisposisiClient selectedTaskId="task" initialData={data}/>);expect(html).toContain('Selesaikan finalisasi dan pengiriman kepada pemberi disposisi.');expect(html).toContain('penugasan tidak otomatis membukanya');expect(html).toContain('Lanjutkan Draft Surat');expect(html).not.toContain('Lihat surat acuan');expect(html).not.toContain('Terima Hasil dan Selesaikan');expect(html).toContain('disabled');});
it('riwayat return/submission terpisah tetap tampil, hasil lama tidak ditimpa',()=>{const t={...task,status:'REVISION_REQUESTED' as const,submissions:[{id:'s1',note:'Hasil pertama',created_at:'2026-11-18T01:00:00Z',result_letter_id:'result',decision:{decision:'RETURN',note:'Perbaiki analisis',created_at:'2026-11-18T02:00:00Z'}},{id:'s2',note:'Hasil diperbaiki',created_at:'2026-11-18T03:00:00Z',result_letter_id:'new'}]};const html=renderToStaticMarkup(<DisposisiClient selectedTaskId="task" initialData={{...data,inbox:[t]}}/>);expect(html).toContain('Hasil pertama');expect(html).toContain('Perbaiki analisis');expect(html).toContain('Hasil diperbaiki');});
it('tautan query tugas akun lain dan query gagal tidak menjadi daftar sukses palsu',()=>{const html=renderToStaticMarkup(<DisposisiClient initialData={{...data,inbox:[]}} initialError="Query gagal" selectedTaskId="private"/>);expect(html).toContain('Query gagal');expect(html).toContain('Disposisi tidak tersedia untuk akun Anda');expect(html).not.toContain('Belum ada disposisi');});
it('menampilkan edit hanya untuk disposisi keluar yang masih bisa dikoreksi',()=>{const editable={...task,id:'editable',status:'NEW' as const,recipientId:'staff',editable:true,responseLetterId:undefined};const html=renderToStaticMarkup(<DisposisiClient initialData={{...data,inbox:[task],outbox:[editable],canCreateDisposition:true,canReceiveDisposition:false}} selectedTaskId="editable"/>);expect(html.match(/Edit Disposisi/g)).toHaveLength(1);});

it('keputusan selesai tetap dibuka pada disposisi keluar tanpa tindakan pemeriksaan atau edit',()=>{
 const done={...task,status:'DONE' as const,requested:true,requestDecision:'APPROVED' as const,canExecute:false,canReview:false,editable:false};
 const html=renderToStaticMarkup(<DisposisiClient initialData={{...data,inbox:[],outbox:[done]}} selectedTaskId="task"/>);
 expect(html).toContain('Disetujui · Selesai');expect(html).not.toContain('Periksa Hasil');expect(html).not.toContain('Edit Disposisi');
});
it('pemohon dapat meninjau keputusan tanpa memperoleh hak pemberi',()=>{
 const monitor={...task,status:'IN_REVIEW' as const,requested:true,requestDecision:'FOLLOW_UP' as const,canExecute:false,canReview:false,editable:false};
 const html=renderToStaticMarkup(<DisposisiClient initialData={{...data,inbox:[],monitoring:[monitor]}} selectedTaskId="task"/>);
 expect(html).toContain('Riwayat Permintaan (1)');expect(html).toContain('Tahap: Menunggu Pemeriksaan');expect(html).not.toContain('Periksa Hasil');expect(html).not.toContain('Kirim Hasil untuk Diperiksa');
});
it('pemeriksaan hasil hanya dirender kepada pemberi berwenang',()=>{
 const reviewing={...task,status:'IN_REVIEW' as const,canExecute:false,canReview:true};
 const html=renderToStaticMarkup(<DisposisiClient initialData={{...data,inbox:[],outbox:[reviewing]}} selectedTaskId="task"/>);
 expect(html).toContain('Periksa Hasil');
 expect(renderToStaticMarkup(<DisposisiClient initialData={{...data,inbox:[],outbox:[{...reviewing,canReview:false}]}} selectedTaskId="task"/>)).not.toContain('Periksa Hasil');
});

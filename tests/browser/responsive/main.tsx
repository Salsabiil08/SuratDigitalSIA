import { UsersClient } from '../../../src/app/(dashboard)/admin/pengguna/users-client';
import { BankManagement } from '../../../src/app/(dashboard)/admin/bank/management-client';
import { MasterLetterManagement } from '../../../src/app/(dashboard)/admin/master-surat/management-client';
import { PaymentAccountManagement } from '../../../src/app/(dashboard)/master-rekening/management-client';
import React from 'react';import {createRoot} from 'react-dom/client';import {DashboardShell} from '../../../src/components/layout/dashboard-shell';import {NotifikasiClient} from '../../../src/app/(dashboard)/notifikasi/notifikasi-client';import {LetterEditor} from '../../../src/components/letters/letter-editor';import {SuratSayaClient} from '../../../src/app/(dashboard)/surat/surat-client';import {PersetujuanClient} from '../../../src/app/(dashboard)/persetujuan/persetujuan-client';import {OrganisasiClient} from '../../../src/app/(dashboard)/admin/organisasi/organisasi-client';import {PasswordForm} from '../../../src/app/(dashboard)/profil/password-form';import {DisposisiClient} from '../../../src/app/(dashboard)/disposisi/disposisi-client';import {MailboxClient} from '../../../src/components/mailbox/mailbox-client';import {SignPanel} from '../../../src/components/letters/sign-panel';import {ActionNoticeProvider} from '../../../src/components/ui/action-notice';import {LiveClock} from '../../../src/components/ui/live-clock';import {Card} from '../../../src/components/ui/card';import {PageHeader} from '../../../src/components/ui/page-header';import {Table,TableBody,TableRow,TableCell} from '../../../src/components/ui/table';import {navigationAccess} from '../../../src/domain/navigation-access';import {notifications} from './actions';import '../../../src/app/globals.css';
// Match the app's sans-serif font stack; Next font variables are supplied by the real root layout.
document.documentElement.style.setProperty('--font-inter','Arial');
const params=new URLSearchParams(location.search),role=params.get('role')||'STF',page=params.get('page')||'notifications';const long='ContohNamaDokumenDanPerihalSangatPanjangTanpaSpasi'.repeat(3);
const options:any={user:{id:'actor',fullName:'Pengguna '+role,unit:{id:'fin',code:'FIN',name:'Finance'},position:{code:role,level:role==='STF'?1:role==='GM'?3:role==='DIR'?4:2}},financeUnitId:'fin',people:[{id:'gm',name:'Pejabat GM',title:'General Manager',position:'GM',unit:'FIN',unitId:'fin',level:3,signer:false},{id:'admin-candidate',name:'Super Admin',title:'Admin',position:'ADMIN',unit:'ACH',level:99,signer:false},{id:'sm',name:'Pejabat SM',title:'Senior Manager',position:'SM',unit:'FIN',unitId:'fin',level:2,signer:true},{id:'dir',name:'Pejabat Direktur',title:'Direktur Utama',position:'DIR',unit:'ACH',unitId:'ach',level:4,signer:true},{id:'peer',name:'Penerima '+long,title:'Staff',position:'STF',unit:'FIN',level:1}],banks:[],categories:[],reviewRules:[],reviewerGrants:[],approverGrants:[]};
if(params.has('r05')){
 options.organizationUnits=[{id:'fin',parentId:null},{id:'ach',parentId:null}];
 options.categories=[{code:'PEMBERITAHUAN',name:'Pemberitahuan'}];
 options.paymentAccounts=[];
 if(params.has('no-gm')) options.people=options.people.filter((person:{id:string})=>person.id!=='gm');
 options.people.push({id:'actor',name:'Pembuat Surat',title:'Jabatan '+role,position:role,unit:'FIN',unitId:'fin',level:options.user.position.level,signer:role==='SM'||role==='DIR'});
 if(params.has('multi')) options.people.push({id:'second-gm',name:'Pejabat GM Kedua',title:'General Manager',position:'GM',unit:'FIN',unitId:'fin',level:3,signer:false});
 options.people.push({id:'other-gm',name:'GM Unit Lain',title:'General Manager',position:'GM',unit:'ACH',unitId:'ach',level:3,signer:false});
}
const sidebar:any={name:'Pengguna '+long,initials:'PG',position:role,positionCode:role,positionLevel:options.user.position.level,isSuperAdmin:role==='ADMIN',access:navigationAccess({hasAssignment:true,isSuperAdmin:role==='ADMIN',positionCode:role,isOfficialSigner:true,isFinance:true,reviewerAssigned:role==='GM',approverAssigned:false})};
const letters:any=[{id:'l',officialNumber:'001-IN/FIN/SIA/11.2026',subject:long,recipientText:long,typeName:'Surat Internal',typeCategory:'INTERNAL',status:'NUMBERED',signatureStatus:'WAITING',createdAt:'2026-11-24T18:00:00Z',workflowStatus:'Menunggu TTD'}];
const task:any={id:'task',revision:1,subject:long,instruction:long,priority:'NORMAL',status:'NEW',requiresLetter:false,responseEditable:false,responseFinal:false,integrated:true,sourceAccessible:false,files:[],submissions:[],giverName:long,recipientName:long,createdAt:'2026-11-23T01:00:00Z'};
const mailbox:any={items:[{dispatch_id:'d',letter_id:'l',sender_id:'sender',sender_name:long,subject:long,official_number:'001-IN/FIN/SIA/11.2026',sent_at:'2026-11-24T18:00:00Z',finalized_at:'2026-11-24T17:00:00Z',letter_status:'NUMBERED',recipients:[{profile_id:'actor',name:long,role:'PRIMARY',read_at:null,received_at:null,requires_response:false}]}],total:1,page:1,pageSize:10,pages:1};
let content:React.ReactNode;
if(page==='notifications')content=<NotifikasiClient initialData={notifications} initialUnread={6}/>;
else if(['create','billing','import'].includes(page))content=<LetterEditor source={page==='import'?'UPLOAD':'CREATE'} billing={page==='billing'} initialOptions={options} manualReservation={page==='import'&&!params.has('r05')?{id:'reserved',official_number:'001-Tag/FIN/SIA/11.2026',subject:long,typeCode:'Tag',reserved_signer_id:null,letter_id:null,status:'RESERVED'}:undefined}/>;
else if(page==='master-letter')content=<MasterLetterManagement versions={[]} publish={async()=>({error:'DOCX uji ditolak.'})}/>;
else if(page==='master-bank')content=<BankManagement banks={[
 {id:'bank-a',code:'RK-A',name:'Bank Uji A',is_active:true},
 {id:'bank-b',code:'RK-B',name:'Bank Uji B',is_active:false}
]} saveBank={async()=>({})} saveAccount={async()=>({})}/>;
else if(page==='admin-users')content=<UsersClient selfId="admin" save={async()=>({})} positions={[{id:'sm',name:'Senior Manager'},{id:'staff',name:'Staff'}]} units={[{id:'fin',name:'Finance'},{id:'ach',name:'Accounting'}]} rows={[
 {id:'one',full_name:'Akun Finance',email:'finance@example.test',is_active:true,position:'Senior Manager',positionId:'sm',unit:'Finance',unitId:'fin',canActivate:true,pending:false,isAdmin:false},
 {id:'two',full_name:'Akun Accounting',email:'accounting@example.test',is_active:false,position:'Staff',positionId:'staff',unit:'Accounting',unitId:'ach',canActivate:true,pending:false,isAdmin:false},
]}/>;
else if(page==='master-accounts')content=<PaymentAccountManagement accounts={[
 {id:'acc-a',bank_id:'bank-a',bankName:'Bank Uji A',holder_name:'Pemilik Uji',account_number:'0012',is_active:true}
]} banks={[{id:'bank-a',name:'Bank Uji A',is_active:true}]} save={async()=>({})}/>;
else if(page==='letters')content=<SuratSayaClient initialData={letters}/>;
else if(page==='approval')content=<PersetujuanClient initialData={[{id:'a',letterId:'l',subject:long,letterType:'Surat Eksternal',creatorName:long,recipientName:long,stepOrder:1,totalSteps:2,revision:1}]}/>;
else if(page==='organization')content=<OrganisasiClient tab="unit" initialUnits={[{id:'u',name:long,code:'FIN',isActive:true}]} initialPositions={[{id:'p',name:long,code:'SM',level:2,isActive:true}]}/>;
else if(page==='profile')content=<><PageHeader title="Profil Akun"/><PasswordForm/></>;
else if(page==='sign')content=<Card className="p-5"><SignPanel letter={{id:'l',source:'UPLOAD',signature_areas:[]}} request={{id:'s',sign_order:1}} onSaved={()=>{}}/></Card>;
else if(page==='disposition')content=<DisposisiClient initialData={{pending:[],inbox:[task],outbox:[],availableLetters:[],availableProfiles:[],canCreateDisposition:false,canReceiveDisposition:true} as any}/>;
else if(page==='inbox'||page==='outbox')content=<MailboxClient folder={page==='inbox'?'INBOX':'OUTBOX'} data={mailbox} query={{filter:'ALL',q:'',page:1,pageSize:10}}/>;
else content=<><PageHeader title="Dashboard dan Administrasi"/><LiveClock/><Card className="p-5"><Table><TableBody><TableRow><TableCell>{long}</TableCell><TableCell>{long+'@example.test'}</TableCell><TableCell>Aktif</TableCell></TableRow></TableBody></Table></Card></>;
createRoot(document.getElementById('root')!).render(<ActionNoticeProvider><DashboardShell sidebarUser={sidebar} initialNotifications={notifications} unreadNotificationsCount={6}><section data-fixture-page={page} className="w-full min-w-0">{content}</section></DashboardShell></ActionNoticeProvider>);

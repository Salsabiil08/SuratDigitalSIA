import {getPendingApprovalsAction} from '@/server/actions/approvals';
import {getCurrentUserRoleAction} from '@/server/actions/auth';
import {RetryButton} from '@/components/ui/retry-button';
import {ActionNotice} from "@/components/ui/action-notice";
import React from 'react';
import Link from 'next/link';
import {MailboxFolder,mailboxQuery,mailboxHref} from '@/domain/mailbox';
import {readMailbox} from '@/server/mailbox';
import {MailboxClient} from './mailbox-client';
export async function PreparedMailbox({folder,searchParams}:{folder:MailboxFolder;searchParams:Record<string,string|string[]|undefined>}){
 const query=mailboxQuery(searchParams);
 try{
   const role=folder==='INBOX'?await getCurrentUserRoleAction():null;
   const approvals=folder==='INBOX'?await getPendingApprovalsAction():[];
   const showApprovals=['DIR','GM','SM'].includes(role?.positionCode||'') || approvals.length>0;
   const approvalsOnly=showApprovals&&searchParams.filter==='PENDING_APPROVAL';
   const data=approvalsOnly?{items:[],total:0,page:1,pages:1,pageSize:10}:await readMailbox(folder,query);
   return <MailboxClient folder={folder} query={query} data={data} approvals={approvals} showApprovals={showApprovals} approvalsOnly={approvalsOnly}/>;
 }
 catch{return <div className="space-y-3"><ActionNotice>Kotak surat belum dapat ditampilkan. Silakan coba kembali.</ActionNotice><RetryButton label="Coba Kembali"/></div>;}
}

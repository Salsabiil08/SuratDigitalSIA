import {CorrespondenceHeader} from '@/components/letters/correspondence-header';
import {PreparedMailbox} from '@/components/mailbox/prepared-mailbox';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){return <><CorrespondenceHeader active="/kotak-keluar"/><PreparedMailbox folder="OUTBOX" searchParams={await searchParams}/></>;}

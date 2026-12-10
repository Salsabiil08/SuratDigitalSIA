import { redirect } from 'next/navigation';

export default function Page() {
  redirect('/kotak-masuk?filter=PENDING_APPROVAL');
}

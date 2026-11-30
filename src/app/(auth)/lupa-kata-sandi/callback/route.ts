import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createRecoveryProof, recoveryCookie, recoveryDuration, recoveryOrigin } from '@/server/recovery-session';

export async function GET(request:Request) {
  const params=new URL(request.url).searchParams;
  const code=params.get('code');
  const flowId=params.get('sb_flow_id');
  const redirect=(path:string)=>NextResponse.redirect(new URL(path,recoveryOrigin()));
  try {
    if(code){
      const db=await createClient();
      const {data,error}=await db.auth.exchangeCodeForSession(code,flowId===null?undefined:{flowId});
      if(!error&&data.session&&'redirectType' in data&&data.redirectType==='recovery'){
        (await cookies()).set(recoveryCookie,createRecoveryProof(data.session.access_token,Date.now()+recoveryDuration*1000),{
          httpOnly:true,secure:recoveryOrigin().startsWith('https:'),sameSite:'lax',path:'/',maxAge:recoveryDuration,
        });
        return redirect('/lupa-kata-sandi/kata-sandi-baru');
      }
    }
  } catch {
    console.warn('password_recovery_callback_failed');
  }
  return redirect('/lupa-kata-sandi?status=tautan');
}

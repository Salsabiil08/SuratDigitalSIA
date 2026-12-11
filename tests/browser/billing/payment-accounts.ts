export async function addBillingPaymentAccount(form:FormData){
 const name=String(form.get('bankName'));
 return {account:{id:form.get('account')==='000077'?'new-account':'new-account-'+String(form.get('account')),
   bank_id:name==='Mandiri'?'mandiri':'bank-new',bank_name:name,
   holder_name:String(form.get('holder')),account_number:String(form.get('account'))}};
}

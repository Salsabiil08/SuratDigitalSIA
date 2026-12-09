export async function addBillingPaymentAccount(form:FormData){
 const bankIsNew=form.get('bank')==='new';
 return {account:{id:form.get('account')==='000077'?'new-account':'new-account-'+String(form.get('account')),
   bank_id:bankIsNew?'bank-new':String(form.get('bank')),bank_name:bankIsNew?String(form.get('bankName')):'Bank Mandiri',
   holder_name:String(form.get('holder')),account_number:String(form.get('account'))}};
}

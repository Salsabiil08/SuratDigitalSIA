export async function addBillingPaymentAccount(form:FormData){
 return {account:{id:form.get('account')==='000077'?'new-account':'new-account-'+String(form.get('account')),bank_id:String(form.get('bank')),holder_name:String(form.get('holder')),account_number:String(form.get('account'))}};
}

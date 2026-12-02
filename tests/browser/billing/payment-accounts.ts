export async function addBillingPaymentAccount(form:FormData){
 return {account:{id:'new-account',bank_id:String(form.get('bank')),holder_name:String(form.get('holder')),account_number:String(form.get('account'))}};
}

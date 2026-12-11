export type CatalogBank = {id:string; name:string; code:string|null;legacy_account_materialized?:boolean};
export type CatalogAccount = {id:string;bank_id:string;holder_name:string;account_number:string};

export function normalizeBankName(name:string) {
  return name.trim().replace(/^bank\s+/i,'').replace(/\s+/g,' ');
}

export function legacyPaymentAccount(bank: CatalogBank) {
  const parts = bank.name.match(/^(.+?) \(([^()]+)\)$/);
  if (!parts?.[1]?.trim() || !parts[2]?.trim() || !bank.code || !/^[0-9]{6,30}$/.test(bank.code)) return;
  return {bankName:normalizeBankName(parts[1]), holder:parts[2].trim(), number:bank.code};
}

export function paymentAccountCatalog(banks: CatalogBank[], accounts: CatalogAccount[]) {
  const bankNames=new Map(banks.map(bank=>[bank.id,legacyPaymentAccount(bank)?.bankName ?? normalizeBankName(bank.name)]));
  const keys=new Set(accounts.map(account=>JSON.stringify([bankNames.get(account.bank_id)?.toLowerCase(),account.account_number])));
  const legacy:CatalogAccount[]=[];
  for (const bank of banks) {
    if(bank.legacy_account_materialized)continue;
    const account=legacyPaymentAccount(bank);
    if(!account)continue;
    const key=JSON.stringify([account.bankName.toLowerCase(),account.number]);
    if(keys.has(key))continue;
    keys.add(key);
    legacy.push({id:'legacy:'+bank.id,bank_id:bank.id,holder_name:account.holder,account_number:account.number});
  }
  return {banks:banks.map(bank=>({id:bank.id,name:bankNames.get(bank.id)!})),legacy};
}

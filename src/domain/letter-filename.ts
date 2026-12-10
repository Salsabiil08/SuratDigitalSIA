export function letterFilename(subject: string, format: string, disposition=false) {
  const title=subject.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]+/g,' ').trim().replace(/[. ]+$/,'');
  const stem=title||'Perihal tidak tersedia';
  const safe=/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(stem)?'_'+stem:stem;
  return safe+(disposition?' Hasil Disposisi':'')+'.'+format.toLowerCase();
}

export function letterContentDisposition(subject: string, format: string, attachment=true, disposition=false) {
  const name=letterFilename(subject,format,disposition);
  const ascii=name.replace(/[^\x20-\x7e]/g,'_');
  const utf8=encodeURIComponent(name).replace(/['()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase());
  return (attachment?'attachment':'inline')+'; filename="'+ascii+'"; filename*=UTF-8\'\''+utf8;
}

export function convertedLetterFilename(header: string|null, format: string) {
  const encoded=header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if(!encoded) throw new Error('Nama unduhan surat tidak tersedia.');
  return decodeURIComponent(encoded).replace(/\.[^.]+$/,'.'+format.toLowerCase());
}

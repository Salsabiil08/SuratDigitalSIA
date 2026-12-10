export function positionWithUnit(title: string | undefined, unit?: string, position?: string): string {
  const assignedTitle = title?.trim() || '';
  if (position === 'DIR') return 'Direktur Utama';
  if (position === 'GM') return 'General Manager';
  const role = position === 'SM' ? 'Senior Manager' : assignedTitle;
  const team = unit?.trim();
  if (!team) return role;
  if (!role) return team;
  const normalizedRole = role.toLocaleLowerCase('id-ID');
  const normalizedTeam = team.toLocaleLowerCase('id-ID');
  return normalizedRole === normalizedTeam || normalizedRole.endsWith(' ' + normalizedTeam)
    ? role
    : role + ' ' + team;
}

export function displayPositionTitle(title?: string, position?: string): string {
  const value = title?.trim() ?? '';
  return position === 'SM' || /^(?:Senior Manager|SM)(?:[\s—–-]|$)/i.test(value)
    ? 'Senior Manager'
    : value;
}

export function nameWithPosition(name: string | undefined, title?: string): string {
  const position = displayPositionTitle(title);
  return name && position ? `${name} (${position})` : name || position;
}

export function personOptionLabel(person: {name: string; title?: string; unitName?: string; position?: string}): string {
  const title = positionWithUnit(person.title, person.unitName, person.position);
  return title ? `${title} — ${person.name}` : person.name;
}

export function hasOrganizationSuffix(name: string, positions: {code?: string; name: string}[], units: {name: string}[]): boolean {
  const suffix = name.match(/\(([^()]+)\)\s*$/)?.[1] ?? name.match(/\s[—–-]\s+(.+)$/)?.[1];
  if (!suffix) return false;
  const normalized = suffix.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
  const titles = [...positions.flatMap(p => [p.name, p.code || '']), 'Staff', 'Staf', 'PIC'].filter(Boolean);
  const unitNames = units.map(u => u.name);
  return [...unitNames, ...titles, ...titles.flatMap(title => unitNames.map(unit => positionWithUnit(title,unit)))]
    .some(value => value.toLocaleLowerCase('id-ID') === normalized);
}

export function correspondenceGroups<T extends {position?:string;unitName?:string}>(people: readonly T[]) {
  const groups = new Map<string,T[]>();
  for (const person of people) {
    const key = person.position === 'DIR' || person.position === 'GM' ? 'Tingkat Perusahaan' : person.unitName || 'Unit Kerja';
    const group = groups.get(key) || [];
    group.push(person); groups.set(key,group);
  }
  const rank: Record<string,number> = {DIR:4,GM:3,SM:2,STF:1};
  return [...groups.entries()].sort(([a],[b])=>a===b?0:a==='Tingkat Perusahaan'?-1:b==='Tingkat Perusahaan'?1:a.localeCompare(b,'id')).map(([label, members])=>({label,people:members.sort((a,b)=>(rank[b.position||'']||0)-(rank[a.position||'']||0))}));
}

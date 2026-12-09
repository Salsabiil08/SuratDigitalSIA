export function positionWithUnit(title: string | undefined, unit?: string, position?: string): string {
  const assignedTitle = title?.trim() || '';
  const role = position === 'GM' && assignedTitle === 'General Manager' ? 'GM' : assignedTitle;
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
  const title = displayPositionTitle(person.title, person.position);
  return nameWithPosition(person.name, title === 'Senior Manager' ? title : positionWithUnit(title, person.unitName, person.position));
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

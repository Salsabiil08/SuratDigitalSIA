import Link from 'next/link';

export function MasterTabs({path, label, tabs, active}: {
  path: string;
  label: string;
  tabs: ReadonlyArray<readonly [string, string]>;
  active: string;
}) {
  return <nav aria-label={label} className="flex flex-wrap gap-1 rounded-xl bg-neutral-200/60 p-1">
    {tabs.map(([id, title]) => <Link key={id} href={`${path}?tab=${id}`} aria-current={id===active?'page':undefined}
      className={`rounded-full px-4 py-2 text-xs font-semibold ${id===active?'bg-white text-neutral-900 shadow-sm':'text-neutral-600 hover:bg-white/40 hover:text-neutral-900'}`}>
      {title}
    </Link>)}
  </nav>;
}

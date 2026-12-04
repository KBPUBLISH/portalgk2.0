import { BookOpen, Moon } from 'lucide-react';

export default function WorkspaceSwitcher({ active }: { active: 'kids' | 'bedtime' }) {
    return <nav aria-label="Switch app workspace" className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white p-1 text-sm">
        {([
            { key: 'kids', label: 'Godly Kids', href: '/', Icon: BookOpen },
            { key: 'bedtime', label: 'Bedtime App', href: '/bedtime', Icon: Moon },
        ] as const).map(({ key, label, href, Icon }) =>
            <a key={key} href={href} aria-current={key === active ? 'page' : undefined}
                className={'inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 font-semibold ' + (key === active ? 'bg-indigo-950 text-white' : 'text-slate-600 hover:bg-slate-100')}>
                <Icon aria-hidden="true" size={15}/>{label}
            </a>)}
    </nav>;
}

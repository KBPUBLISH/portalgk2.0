import { useEffect, useState } from 'react';
import axios from 'axios';
import { Moon, Plus } from 'lucide-react';
import apiClient, { getMediaUrl } from '../services/apiClient';

interface Draft {
    _id: string;
    title: string;
    scripture: string;
    script: string;
    voiceId: string;
    audioUrl: string;
    coverImage: string;
    revision: number;
}
interface Story extends Draft { publishedRevision: number; playCount: number }
interface Catalog { stories: Story[]; albumId: string }
interface Voice { voiceId: string; name: string; customName?: string; enabled?: boolean }
const endpoint = '/api/bedtime-studio';
const inputStyle = 'block w-full rounded-lg border p-2 mt-1 font-normal';
const buttonStyle = 'rounded-lg border bg-white px-4 py-2 disabled:opacity-50';
function newDraft(): Draft {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    return { _id: Array.from(bytes, n => n.toString(16).padStart(2, '0')).join(''),
        title: '', scripture: '', script: '', voiceId: '', audioUrl: '', coverImage: '', revision: 0 };
}
function status(story: Story) {
    if (!story.publishedRevision) return 'Draft';
    return story.revision === story.publishedRevision ? 'Published' : 'Unpublished changes';
}
function explain(error: unknown) {
    if (axios.isAxiosError(error)) return error.response?.data?.message || error.message;
    return error instanceof Error ? error.message : 'Please try again.';
}

export default function BedtimeStudio() {
    const [catalog, setCatalog] = useState<Catalog | null>(null);
    const [voices, setVoices] = useState<Voice[]>([]);
    const [voiceError, setVoiceError] = useState('');
    const [draft, setDraft] = useState<Draft | null>(null);
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    async function refresh() {
        const { data } = await apiClient.get<Catalog>(endpoint);
        setCatalog(data);
    }
    async function loadVoices() {
        try {
            const { data } = await apiClient.get<Voice[]>('/api/voices');
            setVoices(data.filter(v => v.enabled !== false));
            setVoiceError('');
        } catch { setVoiceError('Narrator list unavailable. You can upload an audio file.'); }
    }
    useEffect(() => {
        refresh().catch(e => setError(explain(e)));
        void loadVoices();
    }, []);
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);
    function edit(story: Draft | null) {
        if (dirty && !window.confirm('Discard unsaved changes?')) return;
        setDraft(story); setDirty(false); setMessage(''); setError('');
    }
    function change(values: Partial<Draft>) {
        setDraft(current => current && { ...current, ...values }); setDirty(true); setMessage('');
    }
    async function run(label: string, action: () => Promise<void>) {
        setBusy(label); setError(''); setMessage('');
        try { await action(); } catch (e) { setError(explain(e)); } finally { setBusy(''); }
    }
    async function save() {
        if (!draft) return;
        await run('Saving', async () => {
            const { data } = await apiClient.put<Draft>(endpoint + '/' + draft._id, draft);
            setDraft(data); setDirty(false); setMessage('Draft saved.');
            await refresh();
        });
    }
    async function publish() {
        if (!draft || dirty) return;
        await run('Publishing', async () => {
            await apiClient.post(endpoint + '/' + draft._id + '/publish', { revision: draft.revision });
            setMessage('Published to the Godly Kids Bedtime album.');
            await refresh();
        });
    }
    async function upload(file: File, audio: boolean) {
        await run('Uploading', async () => {
            const form = new FormData(); form.append('file', file);
            const path = audio ? 'audio?bookId=playlists&type=audio' : 'image?bookId=playlists&type=cover';
            const { data } = await apiClient.post('/api/upload/' + path, form, { timeout: 600000 });
            if (!data.url) throw Error('Upload returned no file URL.');
            change(audio ? { audioUrl: data.url } : { coverImage: data.url });
        });
    }
    async function narrate() {
        if (!draft) return;
        await run('Generating narration', async () => {
            const { data } = await apiClient.post('/api/tts/generate', { text: draft.script, voiceId: draft.voiceId });
            if (!data.audioUrl) throw Error('Narration returned no audio file.');
            change({ audioUrl: data.audioUrl });
            setMessage('Narration ready to preview. Save the draft to keep it.');
        });
    }
    const active = catalog?.stories.find(s => s._id === draft?._id);
    return <section className="mx-auto max-w-5xl space-y-5">
        <header className="rounded-2xl bg-indigo-950 p-6 text-white">
            <div className="flex items-center gap-2 text-amber-200"><Moon size={19}/> Godly Kids Bedtime</div>
            <h1 className="mt-2 text-3xl font-bold">Audio studio</h1>
        </header>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
        {message && <p role="status" className="text-green-800">{message}</p>}
        {busy && <p role="status">{busy}…</p>}
        {!draft && <div className="rounded-xl border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">Bedtime stories</h2>
                <div className="flex gap-2"><button className={buttonStyle} disabled={!!busy} onClick={() => run('Refreshing', refresh)}>Refresh</button>
                <button className={buttonStyle} disabled={!catalog || !!busy} onClick={() => edit(newDraft())}><Plus className="inline" size={16}/> New story</button></div>
            </div>
            {catalog && <><p className="my-3 text-sm text-gray-600">Album ID for the bedtime app <code className="select-all">{catalog.albumId}</code></p>
            {catalog.stories.length ? <table className="w-full text-left">
                <thead><tr>{['Story','Publishing status','Episode plays'].map(x => <th className="py-3" key={x}>{x}</th>)}</tr></thead>
                <tbody>{catalog.stories.map(s => <tr key={s._id} className="border-t">
                    <td className="py-3"><button disabled={!!busy} className="text-left font-medium text-indigo-700 underline" onClick={() => edit(s)}>{s.title}</button></td>
                    <td>{status(s)}</td><td>{s.playCount.toLocaleString()}</td></tr>)}</tbody></table>
                : <p className="py-8 text-gray-600">Create your first story to start the Bedtime album.</p>}</>}
            {!catalog && !error && <p className="py-4">Loading stories…</p>}
        </div>}
        {draft && <fieldset disabled={!!busy} className="space-y-5 rounded-xl border bg-white p-6">
            <button className="text-indigo-700 underline" onClick={() => edit(null)}>Back to stories</button>
            <h2 className="text-2xl font-semibold">{draft.revision ? 'Edit story' : 'New story'}</h2>
            <label className="block">Story title<input maxLength={200} className={inputStyle} value={draft.title} onChange={e => change({ title: e.target.value })}/></label>
            <label className="block">Scripture reference<input maxLength={200} className={inputStyle} placeholder="Luke 2:1–20" value={draft.scripture} onChange={e => change({ scripture: e.target.value })}/></label>
            <label className="block">Narration script<textarea rows={9} maxLength={50000} className={inputStyle} placeholder="Write the story, reflection, and closing prayer…" value={draft.script} onChange={e => change({ script: e.target.value })}/></label>
            <div className="space-y-3"><label className="block">Narrator<select className={inputStyle} value={draft.voiceId} onChange={e => change({ voiceId: e.target.value })}>
                <option value="">Choose a voice</option>{voices.map(v => <option value={v.voiceId} key={v.voiceId}>{v.customName || v.name}</option>)}</select></label>
                {voiceError && <p>{voiceError} <button className="underline" onClick={loadVoices}>Retry</button></p>}
                <button className={buttonStyle} disabled={!draft.voiceId || !draft.script.trim()} onClick={narrate}>Generate narration</button>
                <label className="block">Upload narration<input type="file" accept="audio/*" className={inputStyle} onChange={e => { const f=e.target.files?.[0]; e.target.value=''; if(f) void upload(f,true); }}/></label>
                {draft.audioUrl && <audio aria-label="Narration preview" controls className="w-full" src={getMediaUrl(draft.audioUrl)}/>}
            </div>
            <label className="block">Story cover<input type="file" accept="image/*" className={inputStyle} onChange={e => { const f=e.target.files?.[0]; e.target.value=''; if(f) void upload(f,false); }}/></label>
            {draft.coverImage && <img className="h-24 rounded-lg" src={getMediaUrl(draft.coverImage)} alt="Story cover preview"/>}
            <div className="flex flex-wrap items-center gap-3"><button className={buttonStyle} disabled={!dirty || !draft.title.trim()} onClick={save}>Save draft</button>
            <button className="rounded-lg bg-indigo-700 px-4 py-2 text-white disabled:opacity-50" disabled={dirty || !draft.revision || !draft.audioUrl || !draft.coverImage || active?.publishedRevision === draft.revision} onClick={publish}>Publish to album</button>
            <span className="text-sm text-gray-600">{dirty ? 'Unsaved changes' : active ? status(active) : ''}</span></div>
        </fieldset>}
    </section>;
}

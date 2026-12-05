import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher';
import { useAuth } from '../contexts/AuthContext';
import './BedtimeWorkspace.css';
import BedtimeProduction from '../components/BedtimeProduction';
import axios from 'axios';
import { Moon, Plus } from 'lucide-react';
import apiClient, { getMediaUrl } from '../services/apiClient';

interface Draft {
    collectionName?:string;
    duration?: number;
    lastProductionBatch?: string;
    productionPlan?: {music:string;cover:string;cues:{prompt:string;fraction:number;anchor?:string}[]};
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
type Daypart = 'morning' | 'night';
interface Catalog { collectionModes?:Record<string,Daypart>; translationRequests?: {_id:string;sourceTitle:string;language:string;sourceRevision:number}[]; collections?:string[]; stories: Story[]; albumId: string }
interface Voice { previewUrl?: string; voiceId: string; name: string; customName?: string; enabled?: boolean }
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
    const [filter,setFilter]=useState('');
    const [newMode,setNewMode]=useState<Daypart>(() => new URLSearchParams(window.location.search).get('mode') === 'morning' ? 'morning' : 'night');
    const [newCollection,setNewCollection]=useState('');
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
        return data;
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
    async function placeEffects() {
        if (!draft || dirty) return;
        await run('Placing sound effects', async () => {
            const {data} = await apiClient.post<Draft>(endpoint+'/production/effects/'+draft._id, {revision:draft.revision}, {timeout:320000});
            setDraft(data);
            setMessage('Sound effect prompts placed. Review the cue sheet below.');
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
            const { data } = await apiClient.post(endpoint+'/production/narration', { text: draft.script, voiceId: draft.voiceId }, {timeout:320000});
            if (!data.audioUrl) throw Error('Narration returned no audio file.');
            change({ audioUrl: data.audioUrl });
            setMessage('Narration ready to preview. Save the draft to keep it.');
        });
    }
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    const { logout } = useAuth();
    const creating = pathname.endsWith('/create') || new URLSearchParams(search).has('create');
    const view = creating ? 'Create' : pathname.endsWith('/analytics') ? 'Analytics' : pathname.endsWith('/publishing') ? 'Publishing' : 'Stories';
    const collections=catalog?.collections || ['Bible Stories','Faith-Filled Fiction','Peaceful Music'];
    const params = new URLSearchParams(search);
    const mode = params.get('mode');
    const daypart = mode === 'morning' || mode === 'night' ? mode : '';
    const modeFor = (name:string) => catalog?.collectionModes?.[name] ?? (name === 'Morning Devotions' ? 'morning' : 'night');
    const matchingCollections = collections.filter(name => !daypart || modeFor(name) === daypart);
    const modeQuery = daypart ? 'mode='+daypart : '';
    function changeMode(value:string) {
        setFilter('');
        setNewMode(value === 'morning' ? 'morning' : 'night');
        if (value) params.set('mode',value); else params.delete('mode');
        navigate({pathname,search:params.toString()},{replace:true});
    }
    const visibleStories = catalog?.stories.filter(s=>!daypart || modeFor(s.collectionName||'Bible Stories')===daypart).filter(s=>!filter || (s.collectionName||'Bible Stories')===filter).filter(s => view !== 'Analytics' || s.publishedRevision > 0) || [];
    const published = visibleStories.filter(s => s.publishedRevision > 0);
    const active = catalog?.stories.find(s => s._id === draft?._id);
    const [auditionId, setAuditionId] = useState('');
    const audition = voices.find(v => v.voiceId === (auditionId || draft?.voiceId)) || voices.find(v => v.previewUrl);
    const mixId = draft?.audioUrl.match(/\/mix-([a-f0-9]+)\.mp3(?:[?#]|$)/i)?.[1];
    return <div className="bedtime-workspace">
        <header className="bedtime-top"><div className="bedtime-brand"><Moon fill="currentColor" size={24}/> Little Light</div>
            <WorkspaceSwitcher active="bedtime"/>
            <button className="bedtime-signout" onClick={() => {
                if (dirty && !window.confirm('Discard unsaved changes and sign out?')) return;
                logout(); navigate('/login');
            }}>Sign out</button>
        </header>
        <main className="bedtime-main">
        <div className="bedtime-hero"><div><p>Godly Kids Bedtime</p><h1>Bedtime Studio</h1></div></div>
        <nav aria-label="Bedtime navigation" className="bedtime-tabs">
            {(['Stories','Create','Publishing','Analytics'] as const).map(name => <a key={name}
                href={(name === 'Stories' ? '/bedtime' : name === 'Create' ? '/bedtime?create=1' : '/bedtime/' + name.toLowerCase()) + (modeQuery ? (name === 'Create' ? '&' : '?') + modeQuery : '')}
                aria-current={name === view ? 'page' : undefined}>{name}</a>)}
        </nav>
        <section className="space-y-5">
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
        {message && <p role="status" className="text-green-800">{message}</p>}
        {busy && <p role="status">{busy}…</p>}
        {!draft && <label className="block max-w-xs">Time of day<select className={inputStyle} value={daypart} onChange={e=>changeMode(e.target.value)}>
            <option value="">All times</option><option value="morning">Morning</option><option value="night">Night</option>
        </select></label>}
        {view === 'Create' && !draft && <div className="flex gap-3"><button className={buttonStyle} disabled={!matchingCollections.length} onClick={()=>edit({...newDraft(),collectionName:matchingCollections[0]})}>Create manually</button><button className={buttonStyle} disabled={!!busy} onClick={()=>run('Queuing starter episodes',async()=>{await apiClient.post(endpoint+'/production/starter-episodes');setMessage('Starter episodes queued for review.');})}>Queue collection starters</button></div>}
        {view === 'Create' && !draft && <BedtimeProduction collections={matchingCollections.filter(name=>name!=='Peaceful Music')} voices={voices} refresh={async()=>{await refresh();}}/>}
        {!draft && view!=='Create' && <div className="rounded-xl border bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">{view === 'Stories' ? 'Story library' : view}</h2>
                <div className="flex gap-2"><button className={buttonStyle} disabled={!!busy} onClick={() => run('Refreshing', async()=>{await refresh();})}>Refresh</button>
                {view === 'Stories' && <button className={buttonStyle} disabled={!catalog || !!busy} onClick={() => filter==='Peaceful Music' ? edit({...newDraft(),collectionName:filter}) : navigate('/bedtime?create=1'+(modeQuery?'&'+modeQuery:''))}><Plus className="inline" size={16}/> {filter==='Peaceful Music'?'New music track':'Create'}</button>}</div>
            </div>
            {catalog && <><div className="my-4 flex flex-wrap items-end gap-3">
                <label>Filter by collection<select className={inputStyle} value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All collections</option>{matchingCollections.map(name=><option key={name}>{name}</option>)}</select></label>
                {view==='Stories' && filter && <label>Collection time of day<select className={inputStyle} disabled={!!busy} value={modeFor(filter)} onChange={e=>{
                    const value=e.target.value;
                    void run('Saving collection',async()=>{
                        await apiClient.put(endpoint+'/collections/daypart',{name:filter,daypart:value});
                        await refresh();
                        if(daypart && daypart!==value) changeMode(value);
                        setFilter(filter);
                    });
                }}><option value="morning">Morning</option><option value="night">Night</option></select></label>}
                {view==='Stories' && <details><summary className="cursor-pointer text-indigo-700">Create collection</summary><label>Collection name<input className={inputStyle} value={newCollection} maxLength={80} onChange={e=>setNewCollection(e.target.value)}/></label>
                <label>New collection time of day<select className={inputStyle} value={newMode} onChange={e=>setNewMode(e.target.value as Daypart)}><option value="morning">Morning</option><option value="night">Night</option></select></label>
                <button className={buttonStyle} disabled={!!busy||!newCollection.trim()} onClick={()=>run('Creating collection',async()=>{const {data}=await apiClient.post(endpoint+'/collections',{name:newCollection,daypart:newMode});const updated=await refresh();const assigned=updated.collectionModes?.[data.name] || newMode;if(daypart && daypart!==assigned)changeMode(assigned);setFilter(data.name);setNewCollection('');})}>Create collection</button></details>}
            </div>{view === 'Publishing' && !!catalog.translationRequests?.length && <section><h2>Translation requests</h2>{catalog.translationRequests.map(req=><form key={req._id} onSubmit={event=>{
                event.preventDefault();const fields=new FormData(event.currentTarget);
                void run('Saving translation',async()=>{await apiClient.put(endpoint+'/translations/'+encodeURIComponent(req._id),{title:fields.get('title'),audioUrl:fields.get('audioUrl')});await refresh();});
            }}><strong>{req.sourceTitle} · {({zh:'Mandarin Chinese',hi:'Hindi',es:'Spanish',ar:'Arabic',fr:'French',bn:'Bengali',pt:'Portuguese',ru:'Russian',id:'Indonesian'} as Record<string,string>)[req.language] || req.language}</strong>
            <input className={inputStyle} required name="title" aria-label="Translated title" placeholder="Translated title"/>
            <input className={inputStyle} required name="audioUrl" type="url" aria-label="Translated audio URL" placeholder="HTTPS audio URL"/>
            <button className={buttonStyle} disabled={!!busy}>Make translation available</button></form>)}</section>}
            {view === 'Publishing' && <p className="my-3 text-sm text-gray-600">Album ID for the bedtime app <code className="select-all">{catalog.albumId}</code></p>}
            {view === 'Analytics' && <p className="my-4">{published.reduce((total,s) => total + s.playCount, 0).toLocaleString()} recorded plays across {published.length} published stories</p>}
            {visibleStories.length && view==='Stories' ? <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{visibleStories.map(s=><button key={s._id} className="overflow-hidden rounded-xl border bg-white text-left shadow-sm hover:border-indigo-500" onClick={()=>edit(s)}>
                {s.coverImage?<img src={getMediaUrl(s.coverImage)} alt="" loading="lazy" className="aspect-square w-full object-cover"/>:<div className="grid aspect-square place-items-center bg-indigo-950 text-amber-200"><Moon size={40}/></div>}
                <div className="p-3"><small>{s.collectionName || 'Bible Stories'}</small><h3 className="font-semibold">{s.title}</h3><small>{status(s)}</small></div>
            </button>)}</div> : visibleStories.length ? <table className="w-full text-left">
                <thead><tr>{['Story','Publishing status','Episode plays'].map(x => <th className="py-3" key={x}>{x}</th>)}</tr></thead>
                <tbody>{visibleStories.map(s => <tr key={s._id} className="border-t">
                    <td className="py-3"><button disabled={!!busy} className="text-left font-medium text-indigo-700 underline" onClick={() => edit(s)}>{s.title}</button><small className="block text-gray-600">{s.collectionName || 'Bible Stories'}</small></td>
                    <td>{status(s)}</td><td>{s.playCount.toLocaleString()}</td></tr>)}</tbody></table>
                : <p className="py-8 text-gray-600">{daypart || filter ? 'No stories match these filters.' : view === 'Analytics' ? 'Episode plays will appear here after a story is published and listeners play it.' : view === 'Publishing' ? 'Saved stories will appear here for publishing.' : (filter?'No stories in this collection yet.':'Create your first story to start the Bedtime album.')}</p>}</>}
            {!catalog && !error && <p className="py-4">Loading stories…</p>}
        </div>}
        {draft && <fieldset disabled={!!busy} className="space-y-5 rounded-xl border bg-white p-6">
            <button className="text-indigo-700 underline" onClick={() => edit(null)}>Back to {view.toLowerCase()}</button>
            <h2 className="text-2xl font-semibold">{draft.revision ? 'Edit story' : 'New story'}</h2>
            <label className="block">Story title<input maxLength={200} className={inputStyle} value={draft.title} onChange={e => change({ title: e.target.value })}/></label>
            <label className="block">Story collection<select className={inputStyle} value={draft.collectionName||'Bible Stories'} onChange={e=>change({collectionName:e.target.value})}>{collections.map(name=><option key={name}>{name}</option>)}</select></label>
            <label className="block">Scripture reference<input maxLength={200} className={inputStyle} placeholder="Luke 2:1–20" value={draft.scripture} onChange={e => change({ scripture: e.target.value })}/></label>
            {draft.collectionName!=='Peaceful Music' && <><label className="block">Narration script<textarea rows={9} maxLength={50000} className={inputStyle} placeholder="Write the story, reflection, and closing prayer…" value={draft.script} onChange={e => change({ script: e.target.value })}/></label></>}
            <div className="space-y-3">{draft.collectionName!=='Peaceful Music' && <><label className="block">Narrator<select className={inputStyle} value={draft.voiceId} onChange={e => change({ voiceId: e.target.value })}>
                <option value="">Choose a voice</option>{voices.map(v => <option value={v.voiceId} key={v.voiceId}>{v.customName || v.name}</option>)}</select></label>
                <details className="space-y-2" open>
                    <summary>Audition ElevenLabs voices</summary>
                    <label className="block">Preview voice<select className={inputStyle} value={audition?.voiceId || ''} onChange={e => setAuditionId(e.target.value)}>
                        {voices.map(v => <option key={v.voiceId} value={v.voiceId}>{v.customName || v.name}</option>)}
                    </select></label>
                    {audition?.previewUrl ? <audio key={audition.voiceId} aria-label="ElevenLabs voice sample" controls preload="none" src={audition.previewUrl} /> : <p>No recorded sample is available for this voice.</p>}
                    {audition && audition.voiceId !== draft.voiceId && <button type="button" className={buttonStyle} onClick={() => change({voiceId: audition.voiceId})}>Use this narrator</button>}
                </details>
                {voiceError && <p>{voiceError} <button className="underline" onClick={loadVoices}>Retry</button></p>}
                <button className={buttonStyle} disabled={!draft.voiceId || !draft.script.trim()} onClick={narrate}>Generate v4 narration</button></>}
                <label className="block">{draft.collectionName==='Peaceful Music'?'Upload instrumental track':'Upload narration'}<input type="file" accept="audio/*" className={inputStyle} onChange={e => { const f=e.target.files?.[0]; e.target.value=''; if(f) void upload(f,true); }}/></label>
                {draft.audioUrl && <div><strong>{mixId ? "Complete episode mix" : draft.audioUrl.includes("/bedtime/voiceovers/") ? "Voice-only narration" : "Story audio"}</strong>{mixId && <p>Mix version {mixId.slice(0,8)}{draft.lastProductionBatch && <> · Production run {draft.lastProductionBatch.slice(-8)}</>}</p>}<audio key={draft.audioUrl + (mixId ? draft.lastProductionBatch || "" : "")} aria-label={mixId ? "Complete episode mix" : "Story audio"} controls className="w-full" src={getMediaUrl(draft.audioUrl)}/></div>}
            </div>
            {draft.duration && <p>Produced duration: {Math.floor(draft.duration/60)}m {Math.round(draft.duration%60)}s</p>}
            {draft.collectionName!=='Peaceful Music' && <button className={buttonStyle} disabled={!!busy || dirty || !draft.revision || !draft.script.trim()} onClick={placeEffects}>Place sound effects</button>}
            {draft.productionPlan && <details open><summary>Sound cues & production prompts</summary><p>Music: {draft.productionPlan.music}</p><p>Cover: {draft.productionPlan.cover}</p>{draft.productionPlan.cues.map((cue,i)=><p key={i}>{cue.anchor ? <strong>“{cue.anchor}”</strong> : <strong>About {Math.round(cue.fraction*100)}% through</strong>} — {cue.prompt}</p>)}</details>}
            <label className="block">Story cover<input type="file" accept="image/*" className={inputStyle} onChange={e => { const f=e.target.files?.[0]; e.target.value=''; if(f) void upload(f,false); }}/></label>
            {draft.coverImage && <img className="h-24 rounded-lg" src={getMediaUrl(draft.coverImage)} alt="Story cover preview"/>}
            <div className="flex flex-wrap items-center gap-3"><button className={buttonStyle} disabled={!dirty || !draft.title.trim()} onClick={save}>Save draft</button>
            <button className="rounded-lg bg-indigo-700 px-4 py-2 text-white disabled:opacity-50" disabled={dirty || !draft.revision || !draft.audioUrl || !draft.coverImage || active?.publishedRevision === draft.revision} onClick={publish}>Publish to album</button>
            <span className="text-sm text-gray-600">{dirty ? 'Unsaved changes' : active ? status(active) : ''}</span></div>
            {draft.collectionName!=='Peaceful Music' && draft.revision > 0 && !dirty && <BedtimeProduction collections={collections} voices={voices} storyId={draft._id} refresh={async () => {
                const {data}=await apiClient.get<Catalog>(endpoint);
                setCatalog(data);
                const updated=data.stories.find(s=>s._id===draft._id);
                if(updated && updated.revision>draft.revision) setDraft(updated);
            }}/>}
        </fieldset>}
    </section></main></div>;
}

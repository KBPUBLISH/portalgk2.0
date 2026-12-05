import {useEffect,useRef,useState} from 'react';
import axios from 'axios';
import apiClient from '../services/apiClient';

type Voice={voiceId:string;name:string;customName?:string};
type Job={_id:string;brief:string;count:number;completed:number;state:string;stage?:string;error?:string};
type Config={voice:string;reference:string};
const api='/api/bedtime-studio/production';
const field='mt-1 block w-full rounded-lg border p-2';
const button='rounded-lg border px-3 py-2 font-medium disabled:opacity-50';
function errorText(e:unknown){return axios.isAxiosError(e)?String(e.response?.data?.message||e.message):'Please try again.';}

export default function BedtimeProduction({voices,storyId,refresh,collections}:{collections:string[];voices:Voice[];storyId?:string;refresh:()=>Promise<void>}){
    const [jobs,setJobs]=useState<Job[]>([]);
    const [defaults,setDefaults]=useState<Config>({voice:'',reference:''});
    const [saved,setSaved]=useState<Config|null>(null);
    const [preferredCollection,setCollectionName]=useState('Bible Stories');
    const collectionName = collections.includes(preferredCollection) ? preferredCollection : collections[0] || '';
    const [subject,setSubject]=useState('');
    const [count,setCount]=useState(1);
    const [mode,setMode]=useState('scripts');
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const [message,setMessage]=useState('');
    const latestRefresh=useRef(refresh);latestRefresh.current=refresh;
    const latestCount=useRef('');
    const request=useRef<{key:string;id:string}|null>(null);
    useEffect(()=>{
        let closed=false;let initialized=false;let timer:ReturnType<typeof setTimeout>;
        const poll=async(first:boolean)=>{
            try{
                const {data}=await apiClient.get<{settings:Config;batches:Job[]}>(api);
                if(closed)return;
                setJobs(data.batches);
                if(first){initialized=true;setDefaults(data.settings);setSaved(data.settings);}
                const progress=data.batches.map(j=>j._id+'/'+j.completed+'/'+j.state).join('|');
                if(!first&&latestCount.current!==progress)await latestRefresh.current();
                latestCount.current=progress;
            }catch(e){if(!closed)setError(errorText(e));}
            if(!closed)timer=setTimeout(()=>poll(!initialized),6000);
        };
        void poll(true);return()=>{closed=true;clearTimeout(timer);};
    },[]);
    async function act(work:()=>Promise<void>){
        setBusy(true);setError('');setMessage('');
        try{await work();}catch(e){setError(errorText(e));}finally{setBusy(false);}
    }
    const full=!!storyId||mode==='full';
    async function enqueue(){
        const size=storyId?1:count;
        if(full&&!saved?.voice){setError('Save the series narrator before rendering audio.');return;}
        if(size>1&& !window.confirm('Queue '+size+' '+(full?'fully produced episodes with paid voice, music, effects and artwork':'AI-written scripts')+' as private drafts?'))return;
        const payload={storyId,collectionName,count:size,brief:subject,mode:full?'full':'scripts'};
        const key=JSON.stringify(payload);
        if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()};
        await apiClient.post(api+'/batches',{...payload,id:request.current.id});
        request.current=null;setMessage('Queued. You can leave the portal while it runs.');
        setJobs((await apiClient.get(api)).data.batches);
    }
    return <section className="space-y-4 rounded-xl border border-indigo-200 bg-white p-5">
        <h2 className="text-xl font-semibold">{storyId?'Produce this saved script':'Story production'}</h2>
        <details><summary className="cursor-pointer font-medium">Series narrator &amp; cover reference</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label>Narrator<select className={field} value={defaults.voice} onChange={e=>setDefaults({...defaults,voice:e.target.value})}><option value="">Choose a series voice</option>{voices.map(v=><option key={v.voiceId} value={v.voiceId}>{v.customName||v.name}</option>)}</select></label>
            <label>Style reference<input type="file" accept="image/*" className={field} disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;void act(async()=>{const body=new FormData();body.append('file',f);const r=await apiClient.post('/api/upload/image?bookId=playlists&type=cover',body);setDefaults(d=>({...d,reference:r.data.url}));setMessage('Reference uploaded. Save series settings to use it.');});}}/></label>
            </div><p className="my-2 text-sm">{defaults.reference?'Custom reference selected':'Using the included Little Light shepherd illustration'}</p>
            {defaults.reference&&<button type="button" className={button} onClick={()=>setDefaults({...defaults,reference:''})}>Use Little Light artwork</button>}
            <button type="button" className={button} disabled={busy||!defaults.voice} onClick={()=>act(async()=>{await apiClient.put(api+'/defaults',defaults);setSaved(defaults);setMessage('Series settings saved.');})}>Save series settings</button>
        </details>
        {!storyId&&<><label className="block">Destination collection<select className={field} value={collectionName} onChange={e=>setCollectionName(e.target.value)}>{collections.map(name=><option key={name}>{name}</option>)}</select></label><label className="block">Story idea or collection theme<input className={field} value={subject} maxLength={1500} placeholder="Jesus calms the storm, or 100 Bible stories about trusting God" onChange={e=>setSubject(e.target.value)}/></label>
        <div className="flex flex-wrap gap-4"><label>Stories<input className={field} type="number" min={1} max={100} value={count||''} onChange={e=>setCount(Number(e.target.value))}/></label>
        <label>Generate<select className={field} value={mode} onChange={e=>setMode(e.target.value)}><option value="scripts">Scripts &amp; production prompts</option><option value="full">Complete review episodes</option></select></label></div></>}
        <p className="text-sm text-slate-600">{full?'Uses provider credits for narration, instrumental music, scene effects, and a reference-based cover. The finished mix stays in drafts.':'Creates narration scripts, music direction, timed effects prompts, and cover briefs. Generate audio later from any saved draft.'}</p>
        <button type="button" className="rounded-lg bg-indigo-900 px-4 py-2 text-white disabled:opacity-50" disabled={busy||!saved||!collectionName||(!storyId&&(!Number.isInteger(count)||count<1||count>100))||defaults.voice!==saved?.voice||defaults.reference!==saved?.reference} onClick={()=>act(enqueue)}>{storyId?'Generate complete episode':'Queue '+count+(count===1?' story':' stories')}</button>
        {error&&<p role="alert" className="text-red-700">{error}</p>}{message&&<p role="status">{message}</p>}
        {jobs.length>0&&<div><h3 className="font-semibold">Production queue</h3><ul className="divide-y">{jobs.slice(0,10).map(j=><li className="py-2" key={j._id}>
            <strong>{j.brief}</strong><p>{j.completed}/{j.count} ready · {j.state} · {j.stage}</p>
            {j.error&&<p className="text-red-700">{j.error}</p>}
            {j.state!=='done'&&<button type="button" disabled={busy} className="underline" onClick={()=>act(async()=>{await apiClient.post(api+'/batches/'+j._id+'/'+(['queued','running'].includes(j.state)?'pause':'resume'));setJobs((await apiClient.get(api)).data.batches);})}>{['queued','running'].includes(j.state)?'Pause queue':'Resume'}</button>}
        </li>)}</ul></div>}
    </section>;
}

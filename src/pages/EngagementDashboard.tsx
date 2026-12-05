import { useEffect, useState } from 'react';
import apiClient from '../services/apiClient';
import BooksAnalytics from '../components/BooksAnalytics';
import PlaylistsAnalytics from '../components/PlaylistsAnalytics';
import GamesAnalytics from '../components/GamesAnalytics';
import { recentDays, rangeQuery } from '../utils/reportingRange';

type IslandMetrics = { islandVersion?: 'journey' | 'legacy'; availableSince: string | null; trackingFirstSeen?: string | null; eventsAvailableSince?: string | null; foregroundSeconds: number | null; activeSeconds: number | null; buildingSeconds: number | null; builders: number | null; avgBuildingSeconds: number | null; visits: number | null; homeVisits?: number | null; friendVisits?: number | null; buildsPlaced?: number | null; buildsCompleted?: number | null };
type Comparison = { previousStart: string; previousEnd: string; currentActiveDevices: number; previousActiveDevices: number; inBothPeriods: number; onlyCurrentPeriod: number; onlyPreviousPeriod: number; firstObservedInRetainedHistory: number; returningAfterGap: number; currentReturningDevices: number; previousFirstObservedInRetainedHistory: number; previousReturningDevices: number; changePercent: number | null; completeWindows: boolean; coverageComplete: boolean };
type Report = {
  summary: Record<string, number | null>;
  island?: IslandMetrics & { versions?: IslandMetrics[]; legacyVisits: number; legacyVisitSeconds: number };
  comparison?: Comparison | null;
  coverage: { appActivitySince: string | null; contentRetentionDays: number; gameRetentionDays: number; gamesWithoutDuration: number };
};
const number = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString();
const hours = (n: number | null | undefined) => n == null ? '—' : n < 60 ? `${n} s` : n < 3600 ? `${(n / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })} min` : `${(n / 3600).toLocaleString(undefined, { maximumFractionDigits: 1 })} h`;
export default function EngagementDashboard() {
  const [draft, setDraft] = useState(() => recentDays(7));
  const [selected, setSelected] = useState(draft);
  const [query, setQuery] = useState(() => rangeQuery(draft));
  const [validation, setValidation] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [islandVersion, setIslandVersion] = useState<'journey' | 'legacy'>('journey');
  const [tab, setTab] = useState<'games' | 'books' | 'audio'>('games');
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const apply = (value = draft) => {
    try { const next = rangeQuery(value); setQuery(next); setSelected(value); setDraft(value); setValidation(''); setRefresh(v => v + 1); }
    catch (e) { setValidation((e as Error).message); }
  };
  useEffect(() => {
    const controller = new AbortController();
    setReport(null); setError('');
    apiClient.get(`/api/analytics/engagement?${query}`, { signal: controller.signal })
      .then(r => { if (!controller.signal.aborted) setReport(r.data); })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load engagement for these dates. Please retry.'); });
    return () => controller.abort();
  }, [query, refresh]);
  const s = report?.summary;
  const island = report?.island?.versions?.find(v => v.islandVersion === islandVersion);
  const comparison = report?.comparison;
  const cards = [
    ['Active devices', number(s?.activeUsers)], ['App sessions', number(s?.appSessions)], ['Foreground app time', hours(s?.foregroundSeconds)],
    ['Game sessions', number(s?.gameSessions)], ['Game time', hours(s?.gameSeconds)], ['Book opens', number(s?.bookStarts)],
    ['Book completions', number(s?.bookCompletions)], ['Pages read', number(s?.pagesRead)], ['Audio starts', number(s?.audioStarts)],
    ['Recorded listening time', hours(s?.listeningSeconds)], ['Lessons completed', number(s?.lessonCompletions)],
  ];
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold text-gray-900">App engagement</h1><p className="text-gray-600 mt-1">Activity recorded during your selected dates.</p></div>
    <form className="bg-white border rounded-xl p-4 space-y-3" onSubmit={e => { e.preventDefault(); apply(); }}>
      <div className="flex gap-2 flex-wrap">{[7, 30, 90].map(days => <button type="button" key={days} className="px-3 py-2 rounded-lg bg-gray-100 text-sm" onClick={() => apply(recentDays(days))}>Last {days} days</button>)}</div>
      <div className="flex items-end gap-3 flex-wrap">
        <label className="text-sm">From<input aria-label="From date" type="date" required value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} className="block border rounded-lg px-3 py-2" /></label>
        <label className="text-sm">Through<input aria-label="Through date" type="date" required value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} className="block border rounded-lg px-3 py-2" /></label>
        <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg" type="submit">Apply dates</button>
      </div>
      {validation && <p role="alert" className="text-red-700">{validation}</p>}
      <p className="text-sm text-gray-600">Showing {selected.from} through {selected.to}, inclusive · {timezone}</p>
    </form>
    {error ? <p role="alert" className="p-4 bg-red-50 text-red-800 rounded-xl">{error} <button className="underline" onClick={() => setRefresh(v => v + 1)}>Retry</button></p> : !report ? <p role="status">Loading selected dates…</p> : <>
      <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 text-sm space-y-1">
        <p>App sessions and foreground time {report.coverage.appActivitySince ? `are available from ${new Date(report.coverage.appActivitySince).toLocaleString()}` : 'will appear as updated app versions report activity'}. Earlier app and game time cannot be reconstructed. App activity is retained for 90 days.</p>
        <p>Book and audio history may be incomplete beyond {report.coverage.contentRetentionDays} days; game history beyond {report.coverage.gameRetentionDays} days. Earlier dates are incomplete. “—” means unavailable, not zero.</p>
        {report.coverage.gamesWithoutDuration > 0 && <p>{number(report.coverage.gamesWithoutDuration)} game sessions in this range have no recorded duration.</p>}
      </div>
      {report.island && <section className="bg-indigo-50 border border-indigo-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold text-indigo-950">Island activity</h2><label className="text-sm">Island version <select aria-label="Island version" value={islandVersion} onChange={e => setIslandVersion(e.target.value as 'journey' | 'legacy')} className="ml-2 border rounded-lg p-2 bg-white"><option value="journey">New Journey Island</option><option value="legacy">Earlier / untagged island</option></select></label></div>
        {!island?.availableSince && <p className="rounded-lg bg-white p-3 text-sm text-amber-900">No timing coverage for this island version in the selected dates. This does not mean nobody played. Timing cannot be reconstructed before the updated app reported it.</p>}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">{[
          ['Time on island', hours(island?.foregroundSeconds)],
          ['Active island time', hours(island?.activeSeconds)],
          ['Active building time', hours(island?.buildingSeconds)],
          ['Builders (devices)', number(island?.builders)],
          ['Building time per builder', hours(island?.avgBuildingSeconds)],
          ['Island visits', number(island?.visits)],
          ['Buildings placed', number(island?.buildsPlaced)],
          ['Buildings completed', number(island?.buildsCompleted)],
          ['Visits to friends', number(island?.friendVisits)],
        ].map(([label,value]) => <div key={label} className="bg-white rounded-lg p-3"><p className="text-sm text-gray-600">{label}</p><p className="text-xl font-bold">{value}</p></div>)}</div>
        <p className="text-sm text-indigo-950">Active time pauses after 60 seconds without island interaction. Building time covers building menus, placement and the player’s construction actions. Background time and autonomous character work are excluded. These times overlap and should not be added.</p>
        <p className="text-sm">{island?.trackingFirstSeen ? `First timing received for this version: ${new Date(island.trackingFirstSeen).toLocaleString()}. Only updated clients are measured; earlier activity is not backfilled.` : 'Timing for this version has not been received yet.'} Buildings include player and NPC construction; visits to friends count this device visiting another island, not completed multiplayer rounds.</p>
        {(report.island.legacyVisits > 0 || report.island.legacyVisitSeconds > 0) && <p className="text-sm text-amber-900">Older visit records: {number(report.island.legacyVisits)} visits, {hours(report.island.legacyVisitSeconds)} recorded visit time. This can include idle/background time and is not a measure of active building.</p>}
      </section>}
      {comparison && <section className="bg-white border rounded-xl p-5 space-y-3">
        <h2 className="text-lg font-bold">What changed in active devices?</h2>
        <p className="text-sm text-gray-600">{number(comparison.currentActiveDevices)} this period versus {number(comparison.previousActiveDevices)} in the previous equal-length period{comparison.changePercent != null ? ` (${comparison.changePercent > 0 ? '+' : ''}${comparison.changePercent}%)` : ''}. This compares recorded device IDs, not subscriber churn.</p>
        <p className="text-xs text-gray-500">Previous: {new Date(comparison.previousStart).toLocaleString()} to {new Date(comparison.previousEnd).toLocaleString()} (end excluded). Equal elapsed duration; daylight-saving boundaries may differ.</p>
        {(!comparison.completeWindows || !comparison.coverageComplete) && <p className="text-sm text-amber-800">Provisional comparison: a period is still open or extends beyond available tracking history.</p>}
        <p className="text-sm text-gray-700">First observed in retained history: {number(comparison.firstObservedInRetainedHistory)} this period versus {number(comparison.previousFirstObservedInRetainedHistory)} previously. Previously seen devices: {number(comparison.currentReturningDevices)} this period versus {number(comparison.previousReturningDevices)} previously.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{[
          ['Seen in both periods', comparison.inBothPeriods],
          ['Only in this period', comparison.onlyCurrentPeriod],
          ['Only in the previous period', comparison.onlyPreviousPeriod],
        ].map(([label, value]) => <div key={label} className="bg-gray-50 rounded-lg p-3"><p className="text-sm text-gray-600">{label}</p><p className="text-xl font-bold">{number(value as number)}</p></div>)}</div>
        <p className="text-sm text-gray-600">Of devices absent from the previous period, {number(comparison.firstObservedInRetainedHistory)} were first observed in retained tracking history and {number(comparison.returningAfterGap)} returned after a longer gap. First observed does not prove a new download; cleared storage, reinstalling and the 90-day history limit affect identity. Not returning in this window does not prove permanent loss.</p>
      </section>}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">{cards.map(([label, value]) => <div key={label} className="bg-white border rounded-xl p-4"><p className="text-sm text-gray-600">{label}</p><p className="text-2xl font-bold text-gray-900 mt-2">{value}</p></div>)}</div>
      <p className="text-xs text-gray-500">Sessions active across midnight count in each day they were used; their time is split at the date boundary. App and game time overlap and should not be added. Book/audio totals belong to sessions started in the selected dates.</p>
    </>}
    <div className="flex gap-2 bg-white rounded-xl border p-2">{(['games','books','audio'] as const).map(value => <button key={value} onClick={() => setTab(value)} className={`flex-1 rounded-lg p-2 capitalize ${tab === value ? 'bg-indigo-600 text-white' : 'text-gray-700'}`}>{value}</button>)}</div>
    <div key={`${query}:${refresh}`}>
      {tab === 'games' && <GamesAnalytics rangeQuery={query} />}
      {tab === 'books' && <BooksAnalytics rangeQuery={query} />}
      {tab === 'audio' && <PlaylistsAnalytics rangeQuery={query} />}
    </div>
  </div>;
}

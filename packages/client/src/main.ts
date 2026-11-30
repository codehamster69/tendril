import { boot } from './boot';
import './style.css';
import { createEditor, EXAMPLES } from './editor';
import { FarmView } from './farm-view';
import { GameLoop } from './game-loop';
import { RealSim } from './real-sim';
import { mountReference } from './reference';
import { mountIslandHud } from './island-hud';
import { mountDebugger } from './debugger';
import { mountConsole } from './console-panel';
import { mountControls } from './ui';
import { mountStage } from './stage';
import { initSettings } from './settings';
import { challengeCardInfo, mountStartCard } from './start-card';
import { mountAccount, connectRanked } from './account';
import { mountNotice } from './notice';
import { mountUpdates } from './updates';
import { isFirstRun, mountFirstRun } from './firstrun';
import { mountPackets } from './packets';
import { mountProgression, selectedLesson } from './progression';
import { mountCatalogue } from './catalogue-view';
import { mountRating } from './rating';
import { mountResultScreen } from './result-screen';
import { briefOf, challengeScenario, loadChallenge, marketOpensIn, mountArena } from './arena';
import { worldSeedOf } from './challenge-setup';
import { mountGoalHud } from './goal-hud';
import { mountRival } from './machine';
import { FarmApi, signedInHint, wireSiteLinks } from './api-client';
import { startAnalytics, track } from './funnel';
import { mountJoinDuel } from './join-duel';
import { mountAutoSync } from './autosync';
import { mountSound } from './sound';
import { el, toast } from './palette';
import { mountPerfMeter } from './perf-meter';
import { mountWorldFeedback } from './world-feedback';
import { mountDryRun } from './dry-run';
import { mountLiveCode } from './live-code-ui';
import { mountWelcomeBack } from './welcome-back';
import { stressConfig, stressParam } from './stress-farm';
import type { Mode } from './clock';
import type { Scenario } from './sim-protocol';

/** True once per browser: nothing saved, never visited, not signed in. Storage that cannot be read counts as a returning visit. */
function isFirstVisit(): boolean {
  try {
    if (localStorage.getItem('tendril.visited.v1') || localStorage.getItem('tendril.sprout.v1.live') || signedInHint()) return false;
    localStorage.setItem('tendril.visited.v1', '1');
    return true;
  } catch { return false; }
}
initSettings();
wireSiteLinks();
startAnalytics();
if (location.protocol !== 'app:') track('play_open');
mountJoinDuel();
mountSound();
const query = new URLSearchParams(location.search);
// A first-ever visit with no mode in the link lands on today's farm and its start card, not an empty Endless farm.
const requested = query.get('mode') ?? (isFirstVisit() ? 'daily' : null);
// ?mode=challenge&id=<challenge id> plays any challenge; it shares the daily sim mode.
const stressName = stressParam(query);
const stress = stressName ? stressConfig(stressName) : null;
const mode: Mode = stress ? 'sandbox' : requested === 'sandbox' || requested === 'campaign' || requested === 'daily' ? requested : requested === 'challenge' ? 'daily' : 'live';
// Signed-in players get their Endless farm by default; ?ranked=0 opens the local farm instead.
const rankedParam = query.get('ranked');
const ranked = mode === 'live' && (rankedParam === '1' || (rankedParam === null && signedInHint()));

const api = new FarmApi();
const lesson = selectedLesson();
const challenge = mode === 'daily' ? await loadChallenge(api, query) : null;
const isSeason = challenge?.kind === 'season';
const suffix = stress ? `.stress.${stress.name}` : mode === 'campaign' ? `.${lesson.id}` : challenge ? `.${challenge.id}` : '';
// A practice farm has its own save (per world seed); the editor text is shared with the real day, so one program serves both.
const farmSuffix = challenge?.practice ? `${suffix}.practice${worldSeedOf(challenge)}` : suffix;
const scenario: Scenario = stress ? stress.scenario : { kind: mode, ...(mode === 'campaign' ? { features: lesson.features, setup: lesson.setup, tickLimit: lesson.tickLimit } : challenge ? challengeScenario(challenge) : {}) };
const sim = new RealSim(mode, {
  scenario, storageKey: `sprout.v1.${mode}${farmSuffix}`, authoritative: ranked ? await connectRanked(api, rankedParam !== '1') : undefined,
  seed: stress ? stress.seed : mode === 'campaign' ? lesson.seed : challenge ? worldSeedOf(challenge) : undefined,
});
window.addEventListener('tendril:recovered', () => toast('Farm restored from the server', 'This device\'s saved copy did not match, so your farm was rebuilt from the last checkpoint the server accepted and is catching up. Nothing on the server was lost.'));
const names = { live: sim.ranked ? 'Endless · server-verified' : 'Local live · unverified', sandbox: 'Sandbox', campaign: 'Campaign', daily: isSeason ? 'Weekly season' : 'Daily challenge' };
document.getElementById('mode-label')!.textContent = stress ? `Stress farm · ${stress.plots} plots, ${stress.bots} bots · local only` : challenge?.practice ? 'Practice farm' : names[mode];
document.getElementById('mode-note')!.textContent = mode === 'live' ? (sim.ranked ? '10 ticks per second · syncs to the server as it runs' : '10 ticks per second · local and unverified until connected') : mode === 'sandbox' ? 'Experiment freely · separate from your live farm' : mode === 'daily' ? (challenge?.practice ? `Practice · nothing is submitted · ${challenge.ticks.toLocaleString('en-US')} ticks` : `${challenge && briefOf(challenge) ? 'One brief' : 'The same seed'} for everyone · ${challenge?.ticks.toLocaleString('en-US') ?? '3,000'} ticks`) : 'Learn one recipe at a time';
const loop = new GameLoop(sim);
const firstRun = !stress && await isFirstRun(mode, sim.ranked, query, sim.prefix);
boot.done('save');
const editor = createEditor(document.getElementById('editor')!, `tendril.sprout.v1.${mode}${suffix}`, stress ? stress.source : mode === 'campaign' ? lesson.starter : mode === 'daily' ? EXAMPLES.daily!.source : firstRun ? '' : undefined);
const view = new FarmView(document.getElementById('farm-canvas') as HTMLCanvasElement);
view.setDay({ runTicks: scenario.tickLimit ?? null, seed: () => sim.meta.seed, weatherBias: scenario.setup?.weatherBias });
const perf = mountPerfMeter({ renderInfo: () => view.renderInfo(), canvas: document.getElementById('farm-canvas') as HTMLCanvasElement }, query);

mountControls({ loop, editor });
mountConsole(editor);
mountDebugger();
mountReference((code) => editor.setSource(editor.getSource() + '\n' + code + '\n'));
mountIslandHud(view, () => sim.meta.seed, () => scenario.tickLimit ?? null);
if (challenge) view.setMarket(challenge.market ?? null, { opensInDays: marketOpensIn(challenge) });
mountProgression({ loop, editor, view, api });
if (firstRun) mountFirstRun({ editor });
if (!stress) mountPackets({ editor, api, mode });
if (challenge) mountRival({ api, challenge }); // before the HUD, the result screen and the start card, which read it
if (challenge) mountArena({ loop, api, challenge });
if (challenge) mountResultScreen({ loop, api, challenge, view });
if (challenge) mountGoalHud({ challenge });
mountNotice({ live: mode === 'live', verified: sim.ranked });
mountUpdates();
mountRating(api);
mountAccount(api, sim);
mountStage({ loop, editor, api, current: isSeason ? 'season' : mode, ranked: sim.ranked }); // last: it moves panels that the mounts above create
mountStartCard({ loop, skip: !!stress || firstRun, info: challenge ? challengeCardInfo(challenge) : mode === 'campaign' ? { eyebrow: `Lesson · ${lesson.title}`, goal: lesson.goal, par: null, ticks: lesson.tickLimit } : null });
mountCatalogue({ editor }); // after the stage: it badges the menu button and entry
mountWorldFeedback({ view, editor });
if (!stress) { const run = loop.run.bind(loop); loop.run = () => { track('run_code'); run(); }; } // M1: "ran code" counter
mountLiveCode({ loop, editor });
if (!stress) mountDryRun({ loop, editor }); // after the stage: it adds a button to the transport bar
if (!stress && sim.ranked) mountWelcomeBack({ sim, api, revealLine: (line) => editor.revealLine(line) });
if (sim.ranked) mountAutoSync(api, sim, document.getElementById('mode-note'));
window.addEventListener('tendril:snapshot', (event) => view.update((event as CustomEvent).detail));

declare global { interface Window { tendril?: { sim: RealSim; editor: typeof editor; loop: GameLoop; view: FarmView; perf: typeof perf } } }
if (import.meta.env.DEV || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) window.tendril = { sim, editor, loop, view, perf };

const PACKETS_OPTION = '__packets';
const examples = document.getElementById('examples') as HTMLSelectElement;
for (const [key, entry] of Object.entries(EXAMPLES)) examples.append(el('option', { value: key, text: entry.title }));
// One picker: the built-in examples, then the seed packets other players shared.
examples.append(el('option', { value: PACKETS_OPTION, text: 'Seed packets from players…' }));
examples.addEventListener('change', () => {
  if (examples.value === PACKETS_OPTION) { examples.value = ''; window.dispatchEvent(new Event('tendril:open-packets')); return; }
  const example = EXAMPLES[examples.value];
  if (example && confirm('Replace your editor draft with this example? The farm is kept.')) { editor.setSource(example.source); editor.setErrors([]); editor.setDiagnostics([]); }
  examples.value = '';
});
for (const tab of document.querySelectorAll<HTMLButtonElement>('.deck-tabs button')) tab.addEventListener('click', () => {
  for (const t of document.querySelectorAll<HTMLButtonElement>('.deck-tabs button')) t.setAttribute('aria-selected', String(t === tab));
  for (const p of document.querySelectorAll<HTMLElement>('#view .deck')) p.hidden = p.id !== `deck-${tab.dataset.tab}`;
});

document.querySelector('.skip-link')?.addEventListener('click', (e) => { e.preventDefault(); editor.revealLine(1); });

document.addEventListener('visibilitychange', () => { if (document.hidden && sim.latest()) void sim.flush().catch(() => {}); });
window.addEventListener('pagehide', () => { loop.dispose(); view.dispose(); sim.dispose(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
void loop.setBreakpoints(editor.breakpoints());
// ?stress=1 | small: a fixed, local-only farm (its own sandbox keyspace, never synced). Rebuilt from the same seed on every load.
if (stress) void loop.init(scenario, stress.source).then(() => { boot.done('worker'); }).then(() => loop.startScenario({ ...stress.scenario, seed: stress.seed, source: stress.source })).then(() => loop.step(stress.warmupTicks)).then(() => loop.run()).catch(() => {});
else void loop.init(scenario, editor.getSource()).then(() => boot.done('worker')).catch(() => boot.release());

/**
 * オンライン駅伝（spec 6-9）の端末側：サーバーの呼び口、身分（セーブに残す）、走っている大会の出走券。
 */
import { Capacitor } from '@capacitor/core';
import { create } from 'zustand';
import { soloReportOf } from '../../core/online/solo';
import { runReportOf } from '../../core/online/team';
import type { SoloEventId } from '../../core/race/solo';
import type { RaceSession } from '../../core/race/session';
import { EkidenDayViewer, type RaceViewer } from '../../core/race/viewer';
import type { OnlineBestKind, OnlineSave } from '../../core/save/save';
import type { OnlineIdentity, StartData, SubmitData } from '../../core/services/online';
import { HttpOnlineService } from '../../platform/web/httpOnline';
import { useGame } from './gameStore';

/** サーバーの場所。ブラウザ版は同じサイト、アプリ版は公開先（.env の VITE_ONLINE_API で変えられる） */
const ONLINE_BASE = (import.meta.env.VITE_ONLINE_API as string | undefined)?.trim() || (Capacitor.isNativePlatform() ? 'https://ekispi.munimuniq.com/api/online' : '/api/online');

export const onlineApi = new HttpOnlineService(ONLINE_BASE);

/** 偏りの出ない文字の並び（256 を割り切れる数の文字） */
function randomText(alphabet: string, n: number): string {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

const PID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
const SECRET_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** 身分（無ければ作ってセーブに残す） */
export function ensureIdentity(): OnlineSave {
  const cur = useGame.getState().save.online;
  if (cur) return cur;
  const next: OnlineSave = { pid: randomText(PID_ALPHABET, 20), secret: randomText(SECRET_ALPHABET, 32), blocked: [] };
  useGame.getState().setOnline(next);
  return next;
}

export function identityOf(o: OnlineSave | undefined): OnlineIdentity | null {
  return o ? { pid: o.pid, secret: o.secret } : null;
}

export function updateOnline(patch: Partial<OnlineSave>): void {
  useGame.getState().setOnline({ ...ensureIdentity(), ...patch });
}

/** 走っている公式のレース（結果画面で記録を送る） */
export interface OnlineRun {
  /** セッションのキー（sessions.ts） */
  key: string;
  start: StartData;
  /** 個人種目のとき：種目と、自分で操作する選手 */
  solo?: { event: SoloEventId; runnerId: string; runnerName: string };
  /** 送った結果（送る前は null） */
  result: SubmitData | null;
  /** 送ったときのまちがい */
  error: string | null;
  sending: boolean;
}

interface OnlineState {
  run: OnlineRun | null;
  setRun(run: OnlineRun | null): void;
  patchRun(patch: Partial<OnlineRun>): void;
}

export const useOnline = create<OnlineState>((set, get) => ({
  run: null,
  setRun(run) {
    set({ run });
  },
  patchRun(patch) {
    const run = get().run;
    if (run) set({ run: { ...run, ...patch } });
  },
}));

/** サーバーのまちがいを、画面に出す文にする */
export function onlineErrorText(error: string, message?: string): string {
  if (message) return message;
  if (error === 'network') return 'サーバーにつながりませんでした。電波のよいところで、もう一度ためしてください';
  if (error === 'not_configured') return 'オンライン駅伝は準備中です。もうしばらくお待ちください';
  if (error === 'update_required') return 'ゲームの計算が新しくなりました。アプリを最新の版に更新してください（ブラウザ版はページを読み込み直してください）';
  if (error === 'server_old') return 'サーバーの更新中です。しばらくしてから、もう一度ためしてください';
  if (error === 'bad_identity') return 'この端末の登録の情報が合いません。引き継ぎのあとなら、もとの端末のデータで登録しなおしてください';
  return `うまくいきませんでした（${error}）`;
}

/** 公式記録の自己ベストをこの端末に残す（マイページ）。速くなったときだけ */
function recordBest(kind: OnlineBestKind, timeS: number, runner?: string): void {
  const o = useGame.getState().save.online;
  if (!o) return;
  const cur = o.bests?.[kind];
  if (cur && cur.timeS <= timeS) return;
  updateOnline({ bests: { ...(o.bests ?? {}), [kind]: { timeS, ...(runner ? { runner } : {}), at: new Date().toISOString() } } });
}

/** 走り終えたレースのオーダーと指示を送って、公式記録をもらう（結果画面から1回） */
export async function submitOnlineRun(session: RaceSession, viewer: RaceViewer | null): Promise<void> {
  const st = useOnline.getState();
  const run = st.run;
  const o = useGame.getState().save.online;
  if (!run || run.sending || run.result || !o) return;
  const id = { pid: o.pid, secret: o.secret };
  if (run.solo) {
    if (!viewer || viewer.kind !== 'qualifier') {
      st.patchRun({ error: 'レースの記録が見つかりません' });
      return;
    }
    st.patchRun({ sending: true, error: null });
    const r = await onlineApi.soloSubmit(id, run.start, soloReportOf(viewer, run.solo.runnerId));
    if (r.ok) {
      useOnline.getState().patchRun({ sending: false, result: r.data });
      recordBest(run.solo.event, r.data.timeS, run.solo.runnerName);
      useGame.getState().trackAch([{ kind: 'online', race: run.solo.event, rank: r.data.weekRank, timeS: r.data.timeS }]);
    } else useOnline.getState().patchRun({ sending: false, error: onlineErrorText(r.error, r.message) });
    return;
  }
  if (!(viewer instanceof EkidenDayViewer)) {
    st.patchRun({ error: 'レースの記録が見つかりません' });
    return;
  }
  st.patchRun({ sending: true, error: null });
  const r = await onlineApi.submit(id, run.start, runReportOf(session, viewer));
  if (r.ok) {
    useOnline.getState().patchRun({ sending: false, result: r.data });
    recordBest('ekiden', r.data.timeS);
    useGame.getState().trackAch([{ kind: 'online', race: 'ekiden', rank: r.data.weekRank }]);
  } else useOnline.getState().patchRun({ sending: false, error: onlineErrorText(r.error, r.message) });
}

/**
 * オンライン駅伝のサーバー（server/online/）を HTTP で呼ぶ。ブラウザ版・アプリ版で共通。
 * base：ブラウザ版は同じサイトの /api/online、アプリ版は https://ekispi.munimuniq.com/api/online。
 */
import type { SoloReport } from '../../core/online/solo';
import type { OnlineRunner, RunReport } from '../../core/online/team';
import type { SoloEventId } from '../../core/race/solo';
import type { VoteTally } from '../../core/events/newyear';
import { SIM_VERSION } from '../../core/online/version';
import type { OnlineIdentity, OnlineResult, OnlineService, RankingData, RegisterData, StartData, StatusData, SubmitData, TeamUpload } from '../../core/services/online';

/** 待つ長さ（ミリ秒）。記録を送るときはサーバーでレースを再現するので長め */
const TIMEOUT_MS = 15_000;
const SUBMIT_TIMEOUT_MS = 45_000;

export class HttpOnlineService implements OnlineService {
  constructor(private readonly base: string) {}

  private async post<T>(action: string, body: unknown, timeoutMs = TIMEOUT_MS): Promise<OnlineResult<T>> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.base}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // 計算の版（古い端末のレースをサーバーが断れるように。core/online/version.ts）
        body: JSON.stringify({ ...(body as object), simV: SIM_VERSION }),
        signal: ctl.signal,
        cache: 'no-store',
      });
      const json = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
      if (res.ok && json) return { ok: true, data: json };
      // サーバーが無い（npm run play など）・準備中
      if (res.status === 404 && !json?.error) return { ok: false, error: 'not_configured' };
      return { ok: false, error: json?.error ?? `http_${res.status}`, message: json?.message };
    } catch {
      return { ok: false, error: 'network' };
    } finally {
      clearTimeout(timer);
    }
  }

  status(id: OnlineIdentity | null, detail = false) {
    return this.post<StatusData>('status', id ? { pid: id.pid, ...(detail ? { detail: true } : {}) } : {});
  }
  rename(id: OnlineIdentity, name: string) {
    return this.post<{ name: string }>('rename', { ...id, name });
  }
  register(id: OnlineIdentity, team: TeamUpload) {
    return this.post<RegisterData>('register', { ...id, team });
  }
  unregister(id: OnlineIdentity) {
    return this.post<{ removed: boolean }>('unregister', id);
  }
  start(id: OnlineIdentity, blocked: string[]) {
    return this.post<StartData>('start', { ...id, blocked });
  }
  submit(id: OnlineIdentity, start: StartData, report: RunReport) {
    return this.post<SubmitData>('submit', { ...id, ticket: start.ticket, sig: start.sig, report }, SUBMIT_TIMEOUT_MS);
  }
  ranking(cupId: string | null, pid: string | null, event?: SoloEventId) {
    return this.post<RankingData>('ranking', { cupId, pid, ...(event ? { event } : {}) });
  }
  soloStart(id: OnlineIdentity, event: SoloEventId, runner: OnlineRunner, label: string, blocked: string[]) {
    return this.post<StartData>('solostart', { ...id, event, runner, label, blocked });
  }
  soloSubmit(id: OnlineIdentity, start: StartData, report: SoloReport) {
    return this.post<SubmitData>('solosubmit', { ...id, ticket: start.ticket, sig: start.sig, report }, SUBMIT_TIMEOUT_MS);
  }
  eventResult(eventId: string) {
    return this.post<{ hakone: string[] | null }>('event', { id: eventId });
  }
  votes(eventId: string) {
    return this.post<VoteTally>('votes', { id: eventId });
  }
  vote(id: OnlineIdentity, eventId: string, picks: readonly string[]) {
    return this.post<VoteTally>('vote', { ...id, id: eventId, picks: picks.slice(0, 3) });
  }
  report(id: OnlineIdentity, target: string) {
    return this.post<{ hidden: boolean }>('report', { ...id, target });
  }
}

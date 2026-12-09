/** 育成メインの上部：カレンダー（年タグ・月・残り）と「次の予定」帯。docs/ui-design.md 4-2 */
import { useState } from 'react';
import type { SuccessGame } from '../../../core/success/game';
import { turnDate } from '../../../core/success/calendar';
import { nextPlan, plansAt } from '../../lib/successUi';
import { IconButton } from '../Button';
import { IconChevron } from '../Icons';
import { Modal } from '../Modal';
import { Tabs } from '../Tabs';
import { IconCalendar, IconFlag, IconMenu, IconStopwatch, IconTent } from '../icons/success';

export function Hud({ game, onMenu, onPlan, camp }: { game: SuccessGame; onMenu(): void; onPlan(): void; camp?: boolean }) {
  const d = game.date;
  const plan = nextPlan(game);
  const turn = game.state.turn;
  const planText = plan ? (plan.inTurns === 0 ? `今回 ${plan.item.name}` : `次 ${plan.item.name} まであと${plan.inTurns}ターン`) : '予定はありません';
  const soon = plan !== null && plan.inTurns <= 1;
  return (
    <header className="hud">
      <div className="hud__row">
        <span className={`hud__year ${d.year === 4 ? 'is-last' : ''}`}>
          <span>{d.year}年目</span>
        </span>
        {camp && <span className="hud__camp">合宿中</span>}
        <span className="hud__date" aria-label={`${d.month}月 ${d.half === 0 ? '前半' : '後半'}`}>
          <span key={`m${d.month}`} className="hud__roll hud__roll--m">
            {d.month}
          </span>
          月
          <span key={`t${turn}`} className="hud__roll hud__half">
            {d.half === 0 ? '前半' : '後半'}
          </span>
        </span>
        <span className="hud__left">
          残り <b>{game.turnsLeft}</b>ターン
        </span>
        <IconButton label="メニュー" className="hud__menu" onClick={onMenu}>
          <IconMenu />
        </IconButton>
      </div>
      <button type="button" className="hud__plan" onClick={onPlan}>
        <IconFlag size={18} />
        <span className={soon ? 'is-soon' : ''}>{planText}</span>
        <IconChevron size={16} />
      </button>
    </header>
  );
}

const MONTHS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];

/** 年間カレンダー（1 年 = 3 列 × 4 行）。大会は旗、記録会はストップウォッチ、合宿はテント */
export function CalendarSheet({ game, open, onClose }: { game: SuccessGame; open: boolean; onClose(): void }) {
  return (
    <Modal open={open} onClose={onClose} title="予定">
      <CalendarBody game={game} />
    </Modal>
  );
}

/** 予定の中身（シートでも、PC の右の欄でも使う） */
export function CalendarBody({ game }: { game: SuccessGame }) {
  const cur = game.date;
  const [year, setYear] = useState<number | null>(null);
  const y = year ?? cur.year;
  return (
    <>
      <div className="cal">
        <Tabs<string>
          label="年"
          options={[1, 2, 3, 4].map((n) => ({ id: String(n), label: `${n}年目` }))}
          value={String(y)}
          onChange={(v) => setYear(Number(v))}
        />
        <div className="cal__grid">
          {MONTHS.map((m, m0) => {
            const t0 = (y - 1) * 24 + m0 * 2;
            const items = [0, 1].flatMap((h) => plansAt(game, t0 + h).map((p) => ({ ...p, half: h })));
            const now = y === cur.year && cur.turnInYear >> 1 === m0;
            const d = turnDate(t0, game.state.startYear);
            return (
              <div key={m} className={`cal__month ${now ? 'is-now' : ''}`} aria-label={`${d.season + (m <= 3 ? 1 : 0)}年${m}月`}>
                <b className="cal__m">{m}月</b>
                <ul>
                  {items.map((it, i) => (
                    <li key={i} className={`cal__item cal__item--${it.kind}`}>
                      {it.kind === 'race' ? <IconFlag size={14} /> : it.kind === 'camp' ? <IconTent size={14} /> : <IconStopwatch size={14} />}
                      <span>{it.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="muted">
          <IconCalendar size={16} /> 旗＝大会 ／ ストップウォッチ＝記録会 ／ テント＝合宿
        </p>
      </div>
    </>
  );
}

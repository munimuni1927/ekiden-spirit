/** 選手カード一覧（docs/ui-design.md 5-10） */
import { useMemo, useState } from 'react';
import { formatTime } from '../../core/runner/performance';
import { BALANCE } from '../../core/balance';
import type { ObCard } from '../../core/save/save';
import { ABILITY_KEYS } from '../../core/types/runner';
import { UNIVERSITY_MAP } from '../../data';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { SpecialChips } from '../components/Parts';
import { ObCardView, useCardFace } from '../components/success/ObCard';
import { AbilityRow, SxHeader } from '../components/success/Rows';
import { FaceBox } from '../components/success/Widgets';
import { Tabs } from '../components/Tabs';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { evalRank } from '../lib/successUi';
import { showToast, useGame } from '../store/gameStore';
import { partsFromSeed } from '../lib/face';
import { cardShareRequest, shareWho } from '../share/build';
import { ShareSheet, type ShareRequest } from '../share/ShareSheet';

export function CardsScreen() {
  const loaded = useGame((s) => s.loaded);
  const cards = useGame((s) => s.save.obCards);
  const deleteCard = useGame((s) => s.deleteCard);
  const [sort, setSort] = useState<'new' | 'score'>('new');
  const [open, setOpen] = useState<ObCard | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [shareReq, setShareReq] = useState<ShareRequest | null>(null);
  const faces = useGame((s) => s.cardFaces);
  useReady(loaded);

  const list = useMemo(() => [...cards].sort((a, b) => (sort === 'new' ? b.createdAt.localeCompare(a.createdAt) : b.overallScore - a.overallScore)), [cards, sort]);

  return (
    <div className="sx-screen cards">
      <SxHeader title={`選手カード　${cards.length}枚`} onBack={() => navigate('modes')} />
      {cards.length === 0 ? (
        <div className="cards__empty">
          <svg className="cards__bust" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
            <rect x="2" y="2" width="116" height="116" rx="16" fill="none" stroke="var(--c-ink-3)" strokeWidth="3" strokeDasharray="8 6" />
            <circle cx="60" cy="48" r="22" fill="var(--c-surface-2)" stroke="var(--c-ink-3)" strokeWidth="3" />
            <path d="M18 112c0-26 18-38 42-38s42 12 42 38z" fill="var(--c-surface-2)" stroke="var(--c-ink-3)" strokeWidth="3" strokeLinejoin="round" />
          </svg>
          <p>育成モードを終えると、ここに選手カードが増えます。スカウトでも選手が手に入ります（はじめての10連は無料）</p>
          <Button variant="primary" onClick={() => navigate('scout')}>
            スカウトへ
          </Button>
          <Button onClick={() => navigate('success-new')}>育成モードへ</Button>
        </div>
      ) : (
        <>
          <Tabs<'new' | 'score'>
            label="並べ替え"
            options={[
              { id: 'new', label: '新しい順' },
              { id: 'score', label: '評価順' },
            ]}
            value={sort}
            onChange={setSort}
          />
          <Button className="cards__gacha" onClick={() => navigate('scout')}>
            スカウトで選手をふやす
          </Button>
          <ul className="cards__grid">
            {list.map((c) => (
              <li key={c.id}>
                <ObCardView card={c} onClick={() => setOpen(c)} />
              </li>
            ))}
          </ul>
        </>
      )}

      <Modal
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? `${open.runner.name}` : ''}
        actions={
          open && (
            <>
              <Button variant="primary" onClick={() => setShareReq(cardShareRequest(open, partsFromSeed(open.faceSeed ?? faces[open.id] ?? open.runner.id)))}>
                画像でシェア
              </Button>
              <Button variant="danger" onClick={() => setConfirm(true)}>
                引退させる（カードを消す）
              </Button>
            </>
          )
        }
      >
        {open && <CardDetail card={open} />}
      </Modal>
      <Modal
        open={confirm}
        confirm
        onClose={() => setConfirm(false)}
        title="この選手を引退させますか？"
        actions={
          <>
            <Button
              variant="danger"
              className="btn--solid-danger"
              onClick={async () => {
                const pt = open ? await deleteCard(open.id) : 0;
                setConfirm(false);
                setOpen(null);
                showToast(pt > 0 ? `引退させました（スカウトpt +${pt}）` : '引退させました');
              }}
            >
              引退させる
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              やめる
            </Button>
          </>
        }
      >
        <p>カードは消えて、元に戻せません。スカウトpt が {BALANCE.scout.retireRefund} もどります</p>
      </Modal>
      <ShareSheet req={shareReq} who={shareWho(useGame.getState().save)} onClose={() => setShareReq(null)} />
    </div>
  );
}

function CardDetail({ card }: { card: ObCard }) {
  const parts = useCardFace(card);
  const uni = UNIVERSITY_MAP.get(card.runner.universityId);
  const pb = card.runner.pb;
  const d = new Date(card.createdAt);
  return (
    <div className="psheet">
      <div className="psheet__head">
        <FaceBox parts={parts} uniform={uni?.color ?? '#555b68'} size="lg" tone="me" thick />
        <div>
          <b className="psheet__name">
            {card.runner.name}　評価 {evalRank(card.overallScore)}
          </b>
          <small>{uni?.name}</small>
          <b className="num">{card.overallScore.toLocaleString('ja-JP')}点</b>
        </div>
      </div>
      <div className="ending__rows">
        {ABILITY_KEYS.map((k) => (
          <AbilityRow key={k} k={k} value={card.runner.ability[k]} compact />
        ))}
      </div>
      <h3 className="psheet__h">特殊能力</h3>
      {card.runner.specials.length > 0 ? <SpecialChips ids={card.runner.specials} max={30} /> : <p className="muted">なし</p>}
      <h3 className="psheet__h">持ちタイム</h3>
      <dl className="psheet__pb">
        <div>
          <dt>5000m</dt>
          <dd>{pb.m5000 ? formatTime(pb.m5000, true) : '—'}</dd>
        </div>
        <div>
          <dt>10000m</dt>
          <dd>{pb.m10000 ? formatTime(pb.m10000, true) : '—'}</dd>
        </div>
        <div>
          <dt>ハーフ</dt>
          <dd>{pb.half ? formatTime(pb.half) : '—'}</dd>
        </div>
      </dl>
      <h3 className="psheet__h">実績</h3>
      {card.achievements.length > 0 ? (
        <ul className="psheet__ach">
          {card.achievements.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      ) : (
        <p className="muted">なし</p>
      )}
      <p className="muted">作成日 {Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`}</p>
    </div>
  );
}

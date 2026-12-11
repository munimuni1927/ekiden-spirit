/** イベント（docs/ui-design.md 5-3）：場所チップ・話し手の胸像・選択肢・テキストウィンドウ */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { playSe } from '../../audio/sound';
import type { EventView, SuccessGame } from '../../../core/success/game';
import type { EventPage, GameEventDef } from '../../../core/types/success';
import { Button, IconButton } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { Face } from '../../components/face/Face';
import { IconFast, IconLog } from '../../components/icons/success';
import { Choices, TextWindow } from '../../components/success/TextWindow';
import { SceneArt } from '../../components/success/SceneArt';
import { PopNumbers } from '../../components/success/Widgets';
import { animOff } from '../../lib/motion';
import { textOn } from '../../lib/color';
import { playerParts, speakerOf, uniformOf, type Speaker } from '../../lib/successUi';
import { useGame } from '../../store/gameStore';

type Scene = 'ground' | 'dorm' | 'office' | 'camp' | 'night';

/** 場所の地は 5 色から選ぶ。JSON の指定（scene・place）を使い、なければイベントの種類から決める */
function sceneOf(game: SuccessGame, def: GameEventDef): { scene: Scene; place: string } {
  if (def.scene && def.place) {
    // 合宿中は昼の場面を合宿地にする
    if (game.camp && def.scene !== 'night') return { scene: 'camp', place: `夏合宿・${def.place}` };
    return { scene: def.scene, place: def.place };
  }
  if (game.camp) return { scene: 'camp', place: '夏合宿' };
  if (def.pages.some((p) => p.speaker === 'coach') && def.trigger.timing !== 'afterTraining') return { scene: 'office', place: '監督室' };
  if (def.trigger.timing === 'afterTraining') return { scene: 'ground', place: 'グラウンド' };
  if (def.trigger.timing === 'afterRace') return { scene: 'ground', place: '競技場' };
  return { scene: 'dorm', place: '寮・部室' };
}

export function EventScene({ game, onDone }: { game: SuccessGame; onDone(): void }) {
  // 今のイベントは最初に取り出して持つ（解決するとゲーム側のキューが進むので、画面は自分で持っておく）
  const [cur, setCur] = useState<{ n: number; view: EventView | null }>(() => ({ n: 0, view: game.nextEvent() }));
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (!cur.view) doneRef.current();
    else playSe('event');
  }, [cur.view]);
  if (!cur.view) return <div className="event event--empty" />;
  return <EventBody key={cur.n} game={game} def={cur.view.def} charId={cur.view.charId} onNext={() => setCur((c) => ({ n: c.n + 1, view: game.nextEvent() }))} />;
}

type Phase =
  | { k: 'pages'; idx: number }
  | { k: 'after'; idx: number; pages: EventPage[]; changes: { text: string; good: boolean }[] }
  | { k: 'pops'; changes: { text: string; good: boolean }[] };

function EventBody({ game, def, charId, onNext }: { game: SuccessGame; def: GameEventDef; charId?: string; onNext(): void }) {
  const commit = useGame((s) => s.commit);
  const [phase, setPhase] = useState<Phase>({ k: 'pages', idx: 0 });
  const [picked, setPicked] = useState<number | null>(null);
  const [ff, setFf] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [log, setLog] = useState<{ name: string; text: string }[]>([]);
  const { scene, place } = sceneOf(game, def);
  const choices = def.choices?.map((c) => c.label) ?? [];
  const special = !!def.trigger.charId && (def.trigger.bondMin ?? 0) >= 50;

  const pageAt = (): EventPage | null => {
    if (phase.k === 'pages') return def.pages[phase.idx] ?? null;
    if (phase.k === 'after') return phase.pages[phase.idx] ?? null;
    return null;
  };
  const page = pageAt();
  const speaker = speakerOf(game, page?.speaker);

  // 舞台に立つ人（2 人まで）：その場面の話し手。自分は右に立つ
  const stage = useMemo(() => {
    const ids: string[] = [];
    const all = [...def.pages, ...(def.choices?.flatMap((c) => [...(c.after ?? []), ...(c.failAfter ?? [])]) ?? [])];
    for (const p of all) if (p.speaker && p.speaker !== 'narration' && p.speaker !== 'me' && !ids.includes(p.speaker)) ids.push(p.speaker);
    if (charId && !ids.includes(charId)) ids.unshift(charId);
    const others = ids.slice(0, 2);
    return others.length >= 2 ? others : [...others, 'me'];
  }, [def, charId]);

  const pushLog = (p: EventPage) => setLog((l) => (l.length && l[l.length - 1].text === p.text ? l : [...l, { name: speakerOf(game, p.speaker)?.name ?? '', text: p.text }]));
  useEffect(() => {
    if (page) pushLog(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.text]);

  const resolve = (choice?: number) => {
    const o = game.resolveEvent(choice);
    commit();
    if (o.pages.length > 0) setPhase({ k: 'after', idx: 0, pages: o.pages, changes: o.changes });
    else if (o.changes.length > 0) setPhase({ k: 'pops', changes: o.changes });
    else onNext();
  };

  const next = () => {
    if (phase.k === 'pages') {
      if (phase.idx + 1 < def.pages.length) setPhase({ k: 'pages', idx: phase.idx + 1 });
      else if (choices.length === 0) resolve(undefined);
      // 選択肢があるときは選ぶまで進まない
    } else if (phase.k === 'after') {
      if (phase.idx + 1 < phase.pages.length) setPhase({ ...phase, idx: phase.idx + 1 });
      else if (phase.changes.length > 0) setPhase({ k: 'pops', changes: phase.changes });
      else onNext();
    }
  };

  const pick = (i: number) => {
    setPicked(i);
    window.setTimeout(() => resolve(i), animOff() ? 0 : 380);
  };

  // 早送り：選択肢の手前までページを自動で送る
  const atChoices = phase.k === 'pages' && phase.idx + 1 >= def.pages.length && choices.length > 0;
  useEffect(() => {
    if (!ff || atChoices || phase.k === 'pops' || picked !== null) return;
    const id = window.setTimeout(next, 90);
    return () => window.clearTimeout(id);
  });

  const uni = uniformOf(game);
  const bg = `var(--c-scene-${scene})`;
  const night = scene === 'night';

  return (
    <div className={`event event--${scene}`} style={{ '--scene': bg } as CSSProperties}>
      <div className="event__top">
        <span className="event__place" style={night ? { background: 'var(--c-on-ink)', color: 'var(--c-ink)' } : undefined}>
          {place}
        </span>
        {special && <span className="event__tag">絆イベント</span>}
        <span className="event__title">{def.title}</span>
        <span className="event__tools">
          <IconButton label="ログ" onClick={() => setLogOpen(true)}>
            <IconLog size={22} />
          </IconButton>
          <IconButton label={ff ? '早送りを止める' : '早送り'} className={ff ? 'is-on' : ''} onClick={() => setFf(!ff)} aria-pressed={ff}>
            <IconFast size={22} />
          </IconButton>
        </span>
      </div>
      {special && <i className="event__sash" aria-hidden="true" />}

      <div className="event__stage">
        <SceneArt scene={scene} />
        {stage.map((id) => {
          const sp = id === 'me' ? speakerOf(game, 'me') : speakerOf(game, id);
          if (!sp) return null;
          const active = speaker?.id === id || (!speaker && id === 'me');
          return (
            <div key={id} className={`event__who ${active ? 'is-active' : 'is-dim'}`}>
              <span className={`face-frame face-frame--xl face-frame--${sp.tone} is-thick`}>
                <Face parts={id === 'me' ? playerParts(game) : sp.parts} uniformColor={uni} cond={id === 'me' ? game.state.player.condition : undefined} />
              </span>
            </div>
          );
        })}
        {phase.k === 'pops' && <PopNumbers changes={phase.changes} className="event__pops" />}
      </div>

      {atChoices && <Choices labels={choices} onPick={pick} picked={picked} />}

      {phase.k === 'pops' ? (
        <div className="event__end">
          <Button variant="primary" onClick={onNext}>
            つづける
          </Button>
        </div>
      ) : (
        page && <TextWindow key={`${phase.k}${phase.idx}`} speaker={speakerFor(speaker, page)} text={page.text} onNext={atChoices ? undefined : next} instant={ff} label={`${def.title}の会話`} />
      )}

      <Modal open={logOpen} onClose={() => setLogOpen(false)} title="ログ">
        <ul className="evlog">
          {log.map((l, i) => (
            <li key={i}>
              {l.name && <b>{l.name}</b>}
              <span>{l.text}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

function speakerFor(sp: Speaker | null, _page: EventPage): Speaker | null {
  if (!sp) return null;
  // 夜の場面などで名前帯の文字色を自動で選ぶ（大学カラー地のときは白か墨）
  return sp.bg.startsWith('var(') ? sp : { ...sp, fg: textOn(sp.bg) };
}

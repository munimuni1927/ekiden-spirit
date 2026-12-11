/**
 * 設定画面の「引き継ぎ（PC ⇄ 携帯）」：引き継ぎコードを作ってコピー・ファイルに保存し、
 * 別の端末で貼り付け（またはファイルを選んで）読み込む。読み込む前に中身を見せて、
 * 「選手カードだけ足す」か「すべて置きかえる」を選ぶ。サーバーは使わない。
 */
import { useRef, useState } from 'react';
import { readBundle, summarizeSave, type TransferBundle, type TransferMode, type TransferSummary } from '../../../core/save/transfer';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { decodeTransfer } from '../../lib/transferCode';
import { showToast, useGame } from '../../store/gameStore';

function summaryText(s: TransferSummary): string[] {
  const out = [`選手カード ${s.cards}枚`];
  if (s.successYear !== null) out.push(`育成モードの途中（${s.successName ?? ''} ${s.successYear}年目）`);
  if (s.managerYear !== null) out.push(`監督モードの途中（${s.managerYear}年目）`);
  if (s.obPlays > 0) out.push(`OB駅伝 ${s.obPlays}回`);
  return out;
}

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export function TransferCard() {
  const save = useGame((s) => s.save);
  const exportTransfer = useGame((s) => s.exportTransfer);
  const importTransfer = useGame((s) => s.importTransfer);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState('');
  const [error, setError] = useState('');
  const [incoming, setIncoming] = useState<TransferBundle | null>(null);
  const [mode, setMode] = useState<TransferMode>('addCards');
  const fileRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLTextAreaElement>(null);

  const make = async () => {
    setBusy(true);
    try {
      setCode(await exportTransfer());
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      showToast('コピーしました。もう一方の端末の設定で貼り付けてください');
    } catch {
      // コピーできないブラウザ：文字を選んだ状態にして、手でコピーしてもらう
      codeRef.current?.select();
      showToast('コードを選びました。長押し（または右クリック）でコピーしてください');
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ekiden-hikitsugi-${stamp()}.txt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const check = async (text: string) => {
    setError('');
    if (!text.trim()) {
      setError('コードを貼り付けてください');
      return;
    }
    setBusy(true);
    try {
      const r = readBundle(await decodeTransfer(text));
      if (!r.ok) setError(r.reason);
      else {
        setMode('addCards');
        setIncoming(r.bundle);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '読み込めませんでした');
    } finally {
      setBusy(false);
    }
  };

  const fromFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    setPaste(text);
    await check(text);
  };

  const apply = async () => {
    if (!incoming) return;
    const added = await importTransfer(incoming, mode);
    setIncoming(null);
    setPaste('');
    showToast(mode === 'replace' ? 'データを置きかえました' : added > 0 ? `選手カードを${added}枚足しました` : '新しい選手カードはありませんでした（もう入っています）');
  };

  const now = summarizeSave(save);
  const inc = incoming ? summarizeSave(incoming.save) : null;

  return (
    <>
      <p className="card__text">PCと携帯でセーブは別々です。ここで作る「引き継ぎコード」を、もう一方の端末の設定で読み込むと、選手カードや続きを移せます。</p>

      <section className="xfer" aria-label="引き継ぎコードを作る">
        <h3 className="xfer__h">この端末のデータを送る</h3>
        <small className="muted">{summaryText(now).join('・')}</small>
        {!code ? (
          <Button loading={busy && !incoming && !paste} onClick={make}>
            引き継ぎコードを作る
          </Button>
        ) : (
          <>
            <textarea ref={codeRef} className="xfer__code" readOnly value={code} rows={3} aria-label="引き継ぎコード" onFocus={(e) => e.currentTarget.select()} />
            <small className="muted">{`${code.length.toLocaleString()}文字`}</small>
            <div className="xfer__btns">
              <Button variant="primary" onClick={copy}>
                コピー
              </Button>
              <Button onClick={download}>ファイルに保存</Button>
            </div>
          </>
        )}
      </section>

      <section className="xfer" aria-label="引き継ぎコードを読み込む">
        <h3 className="xfer__h">ほかの端末のデータを受けとる</h3>
        <textarea
          className="xfer__code"
          rows={3}
          value={paste}
          placeholder="EKD1. で始まるコードを貼り付け"
          aria-label="引き継ぎコードを貼り付け"
          onChange={(e) => {
            setPaste(e.target.value);
            setError('');
          }}
        />
        {error && (
          <p className="xfer__err" role="alert">
            {error}
          </p>
        )}
        <div className="xfer__btns">
          <Button variant="primary" loading={busy && !!paste} onClick={() => void check(paste)}>
            読み込む
          </Button>
          <Button onClick={() => fileRef.current?.click()}>ファイルから</Button>
          <input ref={fileRef} type="file" accept=".txt,text/plain" hidden onChange={(e) => void fromFile(e.target.files?.[0])} />
        </div>
      </section>

      <Modal
        open={!!incoming}
        onClose={() => setIncoming(null)}
        title="引き継ぎコードの中身"
        actions={
          <>
            <Button variant={mode === 'replace' ? 'danger' : 'primary'} className={mode === 'replace' ? 'btn--solid-danger' : ''} onClick={() => void apply()}>
              {mode === 'replace' ? 'すべて置きかえる' : '選手カードを足す'}
            </Button>
            <Button variant="ghost" onClick={() => setIncoming(null)}>
              やめる
            </Button>
          </>
        }
      >
        {inc && (
          <div className="xfer__sheet">
            <ul className="xfer__list">
              {summaryText(inc).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <div className="xfer__modes" role="radiogroup" aria-label="読み込み方">
              <button type="button" role="radio" aria-checked={mode === 'addCards'} className={`xfer__mode ${mode === 'addCards' ? 'is-on' : ''}`} onClick={() => setMode('addCards')}>
                <b>選手カードだけ足す</b>
                <small>この端末のデータ（育成・監督の続き）はそのまま。同じカードは足しません</small>
              </button>
              <button type="button" role="radio" aria-checked={mode === 'replace'} className={`xfer__mode ${mode === 'replace' ? 'is-on' : ''}`} onClick={() => setMode('replace')}>
                <b>すべて置きかえる</b>
                <small>この端末のデータ（{summaryText(now).join('・')}）は消えて、元に戻せません</small>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * 画面の途中でエラーが起きても真っ白にしないための受け止め役。
 * セーブは保存済みなので、「読み込み直す」で続きから遊べる。
 * エラーの文面は小さく出しておく（不具合の報告に使える）。
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('画面でエラーが起きました', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <p className="crash__title">表示中にエラーが起きました</p>
        <p className="crash__text">セーブは残っています。読み込み直すと続きから遊べます。</p>
        <div className="crash__actions">
          <button type="button" className="btn btn--primary" onClick={() => location.reload()}>
            読み込み直す
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              location.hash = '#/';
              location.reload();
            }}
          >
            タイトルへ
          </button>
        </div>
        <pre className="crash__detail">{error.message}</pre>
      </div>
    );
  }
}

/**
 * 育成モードを自動で4年間遊ぶ（バランス確認用）。
 *   npx vite-node scripts/success-autoplay.ts [大学ID] [シード]
 */
import { autoPlay } from '../tests/helpers/autoplay';
const r = autoPlay(process.argv[2] ?? 'kikyo', process.argv[3] ?? 'auto1');
console.log(JSON.stringify(r.summary, null, 2));

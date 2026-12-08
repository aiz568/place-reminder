// モジュール間の連絡用の小さなイベントバス。
// GPS監視・接近判定・通知・画面が互いを直接呼ばずに済むようにする。
const target = new EventTarget();

export const bus = {
  /** @returns {() => void} 登録解除関数 */
  on(type, handler) {
    const listener = (e) => handler(e.detail);
    target.addEventListener(type, listener);
    return () => target.removeEventListener(type, listener);
  },
  emit(type, detail) {
    target.dispatchEvent(new CustomEvent(type, { detail }));
  },
};

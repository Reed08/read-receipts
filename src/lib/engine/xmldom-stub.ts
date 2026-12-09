// Stands in for @xmldom/xmldom, which Pixi bundles only for its web-worker
// adapter (unused here). The real library assigns `constructor` on objects
// inheriting from Object.prototype at load time, which throws under Tauri's
// `freezePrototype` hardening. Aliased in vite.config.ts.
export class DOMParser {
  parseFromString(): never {
    throw new Error('XML parsing is not available (web-worker adapter unused)')
  }
}

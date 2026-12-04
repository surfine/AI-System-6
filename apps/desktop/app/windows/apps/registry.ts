// The lazy applications' installers. Each application is its own bundle, so
// opening one parses that application only; each bundle adds its installers
// here, and the application's classic installer file calls them when its lazy
// module loads. A frozen object, replaced (never mutated) as bundles arrive.

type Installer = () => void;

declare global {
  interface Window {}
}

export function offerDeskApps(installers: Record<string, Installer>): void {
  window.AISystem6DeskApps = Object.freeze({ ...window.AISystem6DeskApps, ...installers });
}

/** The chosen channel belongs to this installation, not the synced account. */
export type UpdateChannel = 'stable' | 'beta';
const CHANNEL_KEY = 'feedmiao-update-channel-v1';
export function getUpdateChannel(): UpdateChannel {
  try { return typeof window !== 'undefined' && window.localStorage.getItem(CHANNEL_KEY) === 'beta' ? 'beta' : 'stable'; }
  catch { return 'stable'; }
}
export function saveUpdateChannel(channel: UpdateChannel): boolean {
  if (channel !== 'stable' && channel !== 'beta') return false;
  try { window.localStorage.setItem(CHANNEL_KEY,channel); return true; } catch { return false; }
}
export function isBetaVersion(raw: string): boolean {
  return /^v?\d+\.\d+\.\d+-beta\.[1-9]\d{0,5}$/.test(raw);
}
export function isStableVersion(raw: string): boolean {
  return /^v?\d+\.\d+\.\d+$/.test(raw);
}
export function isChannelVersion(raw: string, channel: UpdateChannel): boolean {
  return isStableVersion(raw) || (channel === 'beta' && isBetaVersion(raw));
}
/** Only the project's supported beta.N format participates in the update order. */
export function compareReleaseVersions(a: string, b: string): number {
  const parse=(v:string)=>{
    const m=v.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-beta\.([1-9]\d{0,5}))?(?:\+[-A-Za-z0-9.]+)?$/);
    return m ? [Number(m[1]),Number(m[2]),Number(m[3]),m[4]?Number(m[4]):Infinity] : [0,0,0,0];
  };
  const x=parse(a),y=parse(b);
  for(let i=0;i<4;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1;
  return 0;
}

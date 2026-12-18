const AVATAR_PALETTE = [
  'bg-rose-500/20 text-rose-300 border-rose-500/35 [[data-theme="light"]_&]:bg-rose-100 [[data-theme="light"]_&]:text-rose-800 [[data-theme="light"]_&]:border-rose-300',
  'bg-sky-500/20 text-sky-300 border-sky-500/35 [[data-theme="light"]_&]:bg-sky-100 [[data-theme="light"]_&]:text-sky-800 [[data-theme="light"]_&]:border-sky-300',
  'bg-emerald-500/20 text-emerald-300 border-emerald-500/35 [[data-theme="light"]_&]:bg-emerald-100 [[data-theme="light"]_&]:text-emerald-800 [[data-theme="light"]_&]:border-emerald-300',
  'bg-amber-500/20 text-amber-300 border-amber-500/35 [[data-theme="light"]_&]:bg-amber-100 [[data-theme="light"]_&]:text-amber-900 [[data-theme="light"]_&]:border-amber-300',
  'bg-violet-500/20 text-violet-300 border-violet-500/35 [[data-theme="light"]_&]:bg-violet-100 [[data-theme="light"]_&]:text-violet-800 [[data-theme="light"]_&]:border-violet-300',
  'bg-teal-500/20 text-teal-300 border-teal-500/35 [[data-theme="light"]_&]:bg-teal-100 [[data-theme="light"]_&]:text-teal-800 [[data-theme="light"]_&]:border-teal-300',
  'bg-orange-500/20 text-orange-300 border-orange-500/35 [[data-theme="light"]_&]:bg-orange-100 [[data-theme="light"]_&]:text-orange-800 [[data-theme="light"]_&]:border-orange-300',
  'bg-indigo-500/20 text-indigo-300 border-indigo-500/35 [[data-theme="light"]_&]:bg-indigo-100 [[data-theme="light"]_&]:text-indigo-800 [[data-theme="light"]_&]:border-indigo-300',
  'bg-pink-500/20 text-pink-300 border-pink-500/35 [[data-theme="light"]_&]:bg-pink-100 [[data-theme="light"]_&]:text-pink-800 [[data-theme="light"]_&]:border-pink-300',
  'bg-cyan-500/20 text-cyan-300 border-cyan-500/35 [[data-theme="light"]_&]:bg-cyan-100 [[data-theme="light"]_&]:text-cyan-800 [[data-theme="light"]_&]:border-cyan-300',
  'bg-lime-500/20 text-lime-300 border-lime-500/35 [[data-theme="light"]_&]:bg-lime-100 [[data-theme="light"]_&]:text-lime-900 [[data-theme="light"]_&]:border-lime-300',
  'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/35 [[data-theme="light"]_&]:bg-fuchsia-100 [[data-theme="light"]_&]:text-fuchsia-800 [[data-theme="light"]_&]:border-fuchsia-300',
] as const;

export function getAvatarColorClass(seed?: string | null, index?: number): string {
  if (typeof index === 'number' && index >= 0) {
    return AVATAR_PALETTE[index % AVATAR_PALETTE.length];
  }
  if (!seed) return AVATAR_PALETTE[0];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

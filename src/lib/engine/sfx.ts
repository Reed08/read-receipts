// Sound effect names that slides can cue. The sounds themselves are
// synthesized with WebAudio (see audio.ts), so they're original and identical
// in the live show and the export.

export const SFX_NAMES = ['tick', 'whoosh', 'drumroll', 'pop', 'chime', 'blip'] as const
export type SfxName = (typeof SFX_NAMES)[number]

export const STATUS_EVENT = 'story-viewer-status';
export const DISPOSE_EVENT = 'story-viewer-dispose';
export type PlaybackStatus = { seconds: number; finished?: boolean; clip?: Blob } | { error: string };

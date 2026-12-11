import { Evented } from './evented';
const bcast = new Evented();
(window as any).__bcast = bcast;
export default bcast;
// Windy's weather flag opened by a plugin (2026-12-10): counted like a plain click with no plugin listening
bcast.on('rqstOpen', (name: string) => {
    if (name === 'picker') (window as any).__pickerOpens = ((window as any).__pickerOpens ?? 0) + 1;
});

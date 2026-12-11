// Test page stand-in for Windy's @windy/singleclick: a click on the map with no plugin listening opens Windy's weather
// "picker" flag (here: window.__pickerOpens counts it). A plugin registered at 'low' priority gets the click instead.
import { Evented } from './evented';
export const singleclick = new Evented();
let low: string | null = null;
export const register = (ident: string, priority: 'high' | 'low') => {
    if (priority === 'low') low = ident;
    return ident;
};
export const release = (ident: string) => {
    if (low === ident) low = null;
};
/** the test page's map calls this on every single click */
export function testClick(ev: { lat: number; lon: number; x: number; y: number }): void {
    if (low) (singleclick as unknown as { emit: (t: string, e: unknown) => void }).emit(low, { ...ev, source: 'singleclick' });
    else (window as unknown as { __pickerOpens: number }).__pickerOpens = ((window as unknown as { __pickerOpens?: number }).__pickerOpens ?? 0) + 1;
}
(window as unknown as { __singleclick: unknown }).__singleclick = { testClick };

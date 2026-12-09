// Drag and drop route files onto the panel (owner, 2026-12-08: "add ... drag-and-drop route file"): one file opens as the
// route (the Route screen opens it, the same as its Open button, so messages and the activity log are the same); several
// files go into Optimise → Compare. Computer only (phones have no file drag). Every step guarded.
import { get, writable } from 'svelte/store';

import { logEvent } from '../lib/activityLog';
import { importRoute } from '../lib/formats';
import { addToCompare, route } from '../state';
import { goScreen } from './nav';

/** A dropped file waiting for the Route screen to open it */
export const droppedRouteFile = writable<File | null>(null);
/** A line for the panel after several files were dropped */
export const dropNote = writable<{ text: string; warn: boolean } | null>(null);

/** True when a drag carries files (not text or a link dragged from the page) */
export function dragHasFiles(e: DragEvent): boolean {
    try {
        return !!e.dataTransfer && Array.from(e.dataTransfer.types ?? []).includes('Files');
    } catch {
        return false;
    }
}

export async function takeDroppedFiles(files: File[]): Promise<void> {
    if (!files.length) return;
    logEvent('route', `Dropped ${files.length} file${files.length > 1 ? 's' : ''} on the panel: ${files.map(f => f.name).join(', ')}`);
    if (files.length === 1) {
        droppedRouteFile.set(files[0]);
        goScreen({ tab: 'route', seg: 'waypoints' });
        return;
    }
    const done: string[] = [];
    const failed: string[] = [];
    for (const f of files) {
        try {
            const r = importRoute(f.name, new Uint8Array(await f.arrayBuffer()));
            if (r.etd == null) r.etd = get(route).etd;
            addToCompare(r);
            done.push(f.name);
        } catch (err) {
            failed.push(`${f.name} (${(err as Error).message})`);
        }
    }
    dropNote.set({
        text: `${done.length ? `${done.length} route${done.length > 1 ? 's' : ''} added to Compare.` : ''}${failed.length ? ` Could not open: ${failed.join('; ')}` : ''}`.trim(),
        warn: failed.length > 0,
    });
    goScreen({ tab: 'optimise', seg: 'compare' });
}

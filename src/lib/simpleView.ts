// Simplified view (owner, 2026-12-14: "a switch ... from Normal to Simplified ... for vessels with no ECDIS or for small ships,
// rowboats and sailing boats ... less settings, no ecdis ... visually understandable that we are in simplified mode").
// What it leaves out, in one place. Research: windy/notes/simplified-view-research-2026-12-14.md

/** Route files that need no ECDIS: chartplotters, Google Earth, spreadsheets (RTZ, RT3, BVS, JRC, Furuno left out) */
export const SIMPLE_FORMATS = ['gpx', 'kml', 'nmea', 'xlsx', 'csv', 'txt'];
/** Settings groups left out: ship roll / pitch hull data, least-fuel optimiser, safe speed and course plan (needs an RPM table) */
export const SIMPLE_HIDDEN_GROUPS = ['motion', 'optimise', 'speedplan'];
/** Graph values left out: engine figures */
export const SIMPLE_HIDDEN_SERIES = ['rpm', 'slip', 'power', 'fuel'];

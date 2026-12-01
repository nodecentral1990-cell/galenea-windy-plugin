// The land map and port list are data files since 0.39 (data/geo/): tests that need them load them here.
import { readFileSync } from 'node:fs';
import { setLandData } from '../src/lib/landMask';
import { setPortsData } from '../src/lib/seaNet';

setLandData(JSON.parse(readFileSync(new URL('../data/geo/land.json', import.meta.url), 'utf8')));
setPortsData(JSON.parse(readFileSync(new URL('../data/geo/ports.json', import.meta.url), 'utf8')).raw);

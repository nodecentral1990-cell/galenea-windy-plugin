// Builds the test page bundle: the real plugin with Windy modules replaced by harness/stubs.
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import rollupSvelte from 'rollup-plugin-svelte';
import { minCss } from '../scripts/min-css.mjs';
import { stripHints } from '../scripts/hints.mjs';
import { cssHash } from '../scripts/css-hash.mjs';
import { cssPack } from '../scripts/css-pack.mjs';
import rollupSwc from 'rollup-plugin-swc3';
import { less } from 'svelte-preprocess-less';
import sveltePreprocess from 'svelte-preprocess';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const stubs = {
    name: 'windy-stubs',
    resolveId(id) {
        if (id.startsWith('@windy/')) return path.join(here, 'stubs', id.slice(7) + '.ts');
        return null;
    },
};

export default {
    input: path.join(here, 'main.ts'),
    output: { file: path.join(here, 'dist/harness.js'), format: 'iife', sourcemap: false },
    onwarn: () => {},
    plugins: [
        stubs,
        minCss(),
        stripHints(),
        cssPack(),
        rollupSvelte({
            // short scoped class names (scripts/css-hash.mjs: Windy's upload size limit)
            compilerOptions: { cssHash },
            // the styles are packed into one (scripts/css-pack.mjs)
            emitCss: true,
            preprocess: { style: less({ math: 'always' }), script: data => sveltePreprocess().script(data) },
        }),
        rollupSwc({ include: ['**/*.ts', '**/*.svelte'] }),
        resolve({ browser: true, extensions: ['.mjs', '.js', '.ts', '.json'], dedupe: ['svelte'] }),
        commonjs(),
    ],
};

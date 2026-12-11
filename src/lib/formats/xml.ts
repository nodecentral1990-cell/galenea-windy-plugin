// Small XML reader and writer for the route files (RTZ, GPX) and Excel sheets.
// It replaces the fast-xml-parser library (about 90 KB in each copy of the plugin: Windy's upload size limit,
// 2026-12-11) and gives the same objects for the settings the plugin always used:
//   attributes as "@_name" (strings, xmlns attributes left out), namespace prefixes removed, values kept as text
//   (trimmed), "#text" for the text of an element that also has attributes or children, repeated elements as arrays
//   (or always, for the names given), an empty element as "". test/xml.test.ts checks it against the library.

export type XmlObj = Record<string, unknown>;

const ENT: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (s: string): string =>
    s.indexOf('&') < 0
        ? s
        : s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e: string) => {
              if (e[0] !== '#') return ENT[e] ?? m;
              const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
              return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
          });
const local = (n: string): string => {
    const i = n.indexOf(':');
    return i < 0 ? n : n.slice(i + 1);
};

interface Node {
    name: string;
    attrs: XmlObj | null;
    kids: Node[];
    text: string | undefined;
}

const ATTR = /([^\s=/]+)\s*=\s*(["'])([\s\S]*?)\2/g;

function readAttrs(s: string): XmlObj | null {
    let out: XmlObj | null = null;
    ATTR.lastIndex = 0;
    for (let m = ATTR.exec(s); m; m = ATTR.exec(s)) {
        const raw = m[1];
        if (raw === 'xmlns' || raw.startsWith('xmlns:')) continue;
        (out ??= {})['@_' + local(raw)] = decode(m[3]);
    }
    return out;
}

const addText = (n: Node, t: string) => {
    t = t.trim();
    if (t) n.text = (n.text ?? '') + decode(t);
};

/** The same object tree fast-xml-parser gave with the plugin's settings. */
export function parseXml(xml: string, isArray: (name: string) => boolean = () => false): XmlObj {
    const root: Node = { name: '', attrs: null, kids: [], text: undefined };
    const stack: Node[] = [root];
    let i = 0;
    const n = xml.length;
    while (i < n) {
        const lt = xml.indexOf('<', i);
        const top = stack[stack.length - 1];
        if (lt < 0) {
            addText(top, xml.slice(i));
            break;
        }
        if (lt > i) addText(top, xml.slice(i, lt));
        if (xml.startsWith('<!--', lt)) {
            const e = xml.indexOf('-->', lt + 4);
            i = e < 0 ? n : e + 3;
        } else if (xml.startsWith('<![CDATA[', lt)) {
            const e = xml.indexOf(']]>', lt + 9);
            const t = xml.slice(lt + 9, e < 0 ? n : e);
            if (t) top.text = (top.text ?? '') + t;
            i = e < 0 ? n : e + 3;
        } else if (xml.startsWith('<!', lt)) {
            // DOCTYPE (with an internal subset in [ ])
            let j = lt + 2;
            let depth = 0;
            for (; j < n; j++) {
                const c = xml[j];
                if (c === '[') depth++;
                else if (c === ']') depth--;
                else if (c === '>' && depth <= 0) break;
            }
            i = j + 1;
        } else if (xml[lt + 1] === '?') {
            const e = xml.indexOf('?>', lt + 2);
            const body = xml.slice(lt + 2, e < 0 ? n : e);
            const m = /^[^\s]+/.exec(body);
            if (m) top.kids.push({ name: '?' + m[0], attrs: readAttrs(body.slice(m[0].length)), kids: [], text: undefined });
            i = e < 0 ? n : e + 2;
        } else if (xml[lt + 1] === '/') {
            const e = xml.indexOf('>', lt);
            if (stack.length > 1) stack.pop();
            i = e < 0 ? n : e + 1;
        } else {
            // a start tag: find its end outside quoted attribute values
            let j = lt + 1;
            let q = '';
            for (; j < n; j++) {
                const c = xml[j];
                if (q) {
                    if (c === q) q = '';
                } else if (c === '"' || c === "'") q = c;
                else if (c === '>') break;
            }
            let body = xml.slice(lt + 1, j);
            const selfClose = body.endsWith('/');
            if (selfClose) body = body.slice(0, -1);
            const m = /^[^\s/>]+/.exec(body);
            const node: Node = { name: local(m ? m[0] : ''), attrs: readAttrs(body.slice(m ? m[0].length : 0)), kids: [], text: undefined };
            top.kids.push(node);
            if (!selfClose) stack.push(node);
            i = j + 1;
        }
    }
    return compress(root, isArray);
}

function compress(node: Node, isArray: (name: string) => boolean): XmlObj {
    const out: XmlObj = {};
    for (const k of node.kids) {
        let val: unknown = compress(k, isArray);
        const o = val as XmlObj;
        if (k.attrs) Object.assign(o, k.attrs);
        else {
            const keys = Object.keys(o);
            if (keys.length === 1 && o['#text'] !== undefined) val = o['#text'];
            else if (!keys.length) val = '';
        }
        if (Object.prototype.hasOwnProperty.call(out, k.name)) {
            const cur = out[k.name];
            if (Array.isArray(cur)) cur.push(val);
            else out[k.name] = [cur, val];
        } else out[k.name] = isArray(k.name) ? [val] : val;
    }
    if (node.text) out['#text'] = node.text;
    return out;
}

const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&apos;').replace(/"/g, '&quot;');

/** XML text from an object tree (as fast-xml-parser's builder wrote it with format: true, indentBy '  ', suppressEmptyNode). */
export function buildXml(obj: XmlObj): string {
    return build(obj, 0);
}

function build(obj: XmlObj, level: number): string {
    const ind = '  '.repeat(level);
    let out = '';
    for (const key of Object.keys(obj)) {
        if (key.startsWith('@_') || key === '#text') continue;
        const v = obj[key];
        const items = Array.isArray(v) ? v : [v];
        for (const item of items) out += element(key, item, level, ind);
    }
    const t = obj['#text'];
    if (t != null && t !== '') out += ind + escText(String(t)) + '\n';
    return out;
}

function element(key: string, v: unknown, level: number, ind: string): string {
    if (v === undefined) return '';
    if (key[0] === '?') {
        return ind + '<' + key + attrStr(v) + '?>\n';
    }
    if (v === null) return ind + '<' + key + '/>\n';
    if (typeof v !== 'object') {
        const s = String(v);
        return s === '' ? ind + '<' + key + '/>\n' : ind + '<' + key + '>' + escText(s) + '</' + key + '>\n';
    }
    const o = v as XmlObj;
    const a = attrStr(o);
    const kids = Object.keys(o).filter(k => !k.startsWith('@_') && k !== '#text');
    const t = o['#text'];
    const hasText = t != null && t !== '';
    if (!kids.length) {
        if (!hasText) return ind + '<' + key + a + '/>\n';
        return ind + '<' + key + a + '>' + escText(String(t)) + '</' + key + '>\n';
    }
    return ind + '<' + key + a + '>\n' + build(o, level + 1) + ind + '</' + key + '>\n';
}

function attrStr(v: unknown): string {
    if (!v || typeof v !== 'object') return '';
    let s = '';
    for (const [k, x] of Object.entries(v as XmlObj)) {
        if (!k.startsWith('@_') || x === undefined || x === null) continue;
        s += ' ' + k.slice(2) + '="' + escText(String(x)) + '"';
    }
    return s;
}

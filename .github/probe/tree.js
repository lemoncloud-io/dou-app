'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const [, , command, a, b] = process.argv;
const roots = () => {
    const out = [];
    const walk = (dir, depth) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const at = path.join(dir, entry.name);
            if (entry.name === 'node_modules') out.push(at);
            else if (depth < 4 && !entry.name.startsWith('.')) walk(at, depth + 1);
        }
    };
    walk('.', 0);
    return out;
};
const record = () => {
    const tree = {};
    const visit = at => {
        const stat = fs.lstatSync(at);
        if (stat.isSymbolicLink()) tree[at] = `link ${fs.readlinkSync(at)}`;
        else if (stat.isDirectory()) for (const name of fs.readdirSync(at)) visit(path.join(at, name));
        else
            tree[at] =
                `${stat.mode & 0o111 ? 'x' : '-'} ${crypto.createHash('sha1').update(fs.readFileSync(at)).digest('hex')}`;
    };
    roots().forEach(visit);
    return tree;
};
if (command === 'record') {
    const tree = record();
    fs.writeFileSync(a, zlib.gzipSync(JSON.stringify(tree)));
    console.log(`${Object.keys(tree).length} entries in ${roots().join(', ')}`);
} else {
    const read = file => JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
    const [left, right] = [read(a), read(b)];
    const diff = [...new Set([...Object.keys(left), ...Object.keys(right)])].filter(key => left[key] !== right[key]);
    console.log(`${a} (${Object.keys(left).length}) vs ${b} (${Object.keys(right).length}): ${diff.length} differ`);
    diff.slice(0, 60).forEach(key => console.log(`  ${key}: ${left[key] ?? 'absent'} | ${right[key] ?? 'absent'}`));
}

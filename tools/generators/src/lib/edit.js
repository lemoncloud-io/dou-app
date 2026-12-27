'use strict';

const read = (tree, file) => {
    const text = tree.read(file, 'utf-8');
    if (text === null) throw new Error(`@chatic/tools: ${file} is not in the workspace; the generator's anchor moved`);
    return text;
};

const anchorError = (file, what) =>
    new Error(`@chatic/tools: no ${what} in ${file}. The file changed shape; update tools/generators to match it.`);

const lineEndAfter = (text, index) => {
    const end = text.indexOf('\n', index);
    return end === -1 ? text.length : end + 1;
};

const lastMatch = (text, pattern) => {
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
    let last = null;
    for (const match of text.matchAll(new RegExp(pattern.source, flags))) last = match;
    return last;
};

const insertAfterLastLine = (tree, file, pattern, insertion, what) => {
    const text = read(tree, file);
    if (text.includes(insertion)) return;
    const match = lastMatch(text, pattern);
    if (!match) throw anchorError(file, what);
    const at = lineEndAfter(text, match.index + match[0].length - 1);
    tree.write(file, text.slice(0, at) + insertion + text.slice(at));
};

const insertBefore = (tree, file, pattern, insertion, what) => {
    const text = read(tree, file);
    if (text.includes(insertion)) return;
    const match = text.match(pattern);
    if (!match) throw anchorError(file, what);
    tree.write(file, text.slice(0, match.index) + insertion + text.slice(match.index));
};

const insertBeforeAfter = (tree, file, start, end, insertion, what) => {
    const text = read(tree, file);
    if (text.includes(insertion)) return;
    const from = text.search(start);
    if (from === -1) throw anchorError(file, what);
    const rest = text.slice(from);
    const close = rest.search(end);
    if (close === -1) throw anchorError(file, what);
    const at = from + close;
    tree.write(file, text.slice(0, at) + insertion + text.slice(at));
};

const appendLine = (tree, file, line) => {
    const text = read(tree, file);
    if (text.includes(line)) return;
    tree.write(file, `${text.replace(/\n*$/, '\n')}${line}\n`);
};

const createFile = (tree, file, content) => {
    if (tree.exists(file)) throw new Error(`@chatic/tools: ${file} already exists`);
    tree.write(file, content);
};

const mirrorLines = (tree, file, pattern, mirror, what) => {
    const text = read(tree, file);
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
    const matches = [...text.matchAll(new RegExp(pattern.source, flags))];
    if (!matches.length) throw anchorError(file, what);
    let result = '';
    let from = 0;
    for (const match of matches) {
        const end = lineEndAfter(text, match.index + match[0].length - 1);
        const line = mirror(match);
        result += text.slice(from, end);
        if (line !== null && !text.includes(line)) result += line;
        from = end;
    }
    tree.write(file, result + text.slice(from));
};

const replaceIn = (tree, file, pattern, replacement, what) => {
    const text = read(tree, file);
    if (!pattern.test(text)) throw anchorError(file, what);
    tree.write(file, text.replace(pattern, replacement));
};

module.exports = {
    replaceIn,
    mirrorLines,
    read,
    insertAfterLastLine,
    insertBefore,
    insertBeforeAfter,
    appendLine,
    createFile,
};

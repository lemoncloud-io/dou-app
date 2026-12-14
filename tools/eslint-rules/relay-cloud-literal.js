'use strict';

const SENTINEL = 'default';
const CLOUD_NAME = /^(cid|cids|cloud|cloudId|cloudIds)$|(Cid|Cids|Cloud|CloudId|CloudIds)$|^cloudId|CLOUD(_ID)?$/;

const unwrap = node => {
    let current = node;
    while (
        current &&
        (current.type === 'TSAsExpression' ||
            current.type === 'TSTypeAssertion' ||
            current.type === 'TSNonNullExpression' ||
            current.type === 'TSSatisfiesExpression' ||
            current.type === 'ChainExpression')
    ) {
        current = current.expression;
    }
    return current;
};

const nameOf = node => {
    const inner = unwrap(node);
    if (!inner) return undefined;
    if (inner.type === 'Identifier') return inner.name;
    if (inner.type === 'MemberExpression') {
        if (!inner.computed && inner.property.type === 'Identifier') return inner.property.name;
        if (inner.property.type === 'Literal' && typeof inner.property.value === 'string') return inner.property.value;
        return undefined;
    }
    if (inner.type === 'LogicalExpression') return nameOf(inner.left) ?? nameOf(inner.right);
    if (inner.type === 'CallExpression') return nameOf(inner.callee);
    if (inner.type === 'ConditionalExpression') return nameOf(inner.consequent) ?? nameOf(inner.alternate);
    return undefined;
};

const isCloudName = node => {
    const name = nameOf(node);
    return typeof name === 'string' && CLOUD_NAME.test(name);
};

const keyName = property => {
    if (property.computed) return undefined;
    if (property.key.type === 'Identifier') return property.key.name;
    if (property.key.type === 'Literal' && typeof property.key.value === 'string') return property.key.value;
    return undefined;
};

const isSentinel = node => node && node.type === 'Literal' && node.value === SENTINEL;

const climb = node => {
    let child = node;
    let parent = node.parent;
    while (
        parent &&
        (parent.type === 'TSAsExpression' ||
            parent.type === 'TSSatisfiesExpression' ||
            parent.type === 'TSNonNullExpression' ||
            parent.type === 'ChainExpression')
    ) {
        child = parent;
        parent = parent.parent;
    }
    return { child, parent };
};

const holderName = node => {
    let child = node;
    let parent = node.parent;
    while (parent && parent.type === 'LogicalExpression') {
        child = parent;
        parent = parent.parent;
    }
    if (!parent) return undefined;
    if (parent.type === 'VariableDeclarator' && parent.init === child && parent.id.type === 'Identifier') {
        return parent.id.name;
    }
    if (parent.type === 'Property' && parent.value === child) return keyName(parent);
    if (parent.type === 'AssignmentExpression' && parent.right === child) return nameOf(parent.left);
    return undefined;
};

const jsxAttributeName = node => {
    const holder = node.parent?.type === 'JSXExpressionContainer' ? node.parent.parent : node.parent;
    if (holder?.type !== 'JSXAttribute' || holder.name.type !== 'JSXIdentifier') return undefined;
    return holder.name.name;
};

const pairsWithCloud = literal => {
    const { child, parent } = climb(literal);
    if (!parent) return false;
    switch (parent.type) {
        case 'BinaryExpression':
            if (!['===', '!==', '==', '!='].includes(parent.operator)) return false;
            return isCloudName(parent.left === child ? parent.right : parent.left);
        case 'LogicalExpression':
            return parent.right === child && (isCloudName(parent.left) || CLOUD_NAME.test(holderName(parent) ?? ''));
        case 'ConditionalExpression':
            if (parent.test === child) return false;
            return isCloudName(parent.consequent === child ? parent.alternate : parent.consequent);
        case 'JSXAttribute':
        case 'JSXExpressionContainer':
            return CLOUD_NAME.test(jsxAttributeName(literal) ?? '');
        case 'CallExpression':
            return parent.arguments.includes(child) && isCloudName(parent.callee);
        case 'Property':
            return parent.value === child && CLOUD_NAME.test(keyName(parent) ?? '');
        case 'VariableDeclarator':
            return parent.init === child && parent.id.type === 'Identifier' && CLOUD_NAME.test(parent.id.name);
        case 'AssignmentExpression':
            return parent.right === child && isCloudName(parent.left);
        case 'AssignmentPattern':
            return parent.right === child && parent.left.type === 'Identifier' && CLOUD_NAME.test(parent.left.name);
        case 'SwitchCase':
            return parent.test === child && isCloudName(parent.parent.discriminant);
        default:
            return false;
    }
};

module.exports = {
    meta: {
        type: 'problem',
        docs: {
            description: "Disallow a hand-written 'default' used as a cloud id; use RELAY_CLOUD_ID or isRelayCloud.",
        },
        schema: [],
        messages: {
            literal:
                "'default' is the relay cloud id. Write RELAY_CLOUD_ID, or isRelayCloud(id) for a comparison, from @chatic/runtime-react (or @chatic/data-model in core libraries).",
        },
    },
    create(context) {
        return {
            Literal(node) {
                if (isSentinel(node) && pairsWithCloud(node)) context.report({ node, messageId: 'literal' });
            },
        };
    },
};

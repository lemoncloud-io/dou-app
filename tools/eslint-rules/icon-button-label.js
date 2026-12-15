'use strict';

const NAME_ATTRIBUTES = new Set(['aria-label', 'aria-labelledby', 'title']);

const elementName = node => (node.name.type === 'JSXIdentifier' ? node.name.name : null);

const attributeNamed = (opening, names) =>
    opening.attributes.some(
        attribute =>
            attribute.type === 'JSXAttribute' &&
            attribute.name.type === 'JSXIdentifier' &&
            names.has(attribute.name.name)
    );

const isHidden = opening =>
    opening.attributes.some(
        attribute =>
            attribute.type === 'JSXAttribute' &&
            attribute.name.type === 'JSXIdentifier' &&
            attribute.name.name === 'aria-hidden' &&
            !(attribute.value && attribute.value.type === 'Literal' && attribute.value.value === 'false') &&
            !(
                attribute.value &&
                attribute.value.type === 'JSXExpressionContainer' &&
                attribute.value.expression.type === 'Literal' &&
                attribute.value.expression.value === false
            )
    );

const hasSpread = opening => opening.attributes.some(attribute => attribute.type === 'JSXSpreadAttribute');

const buttonIsNamedOrHidden = opening =>
    hasSpread(opening) || isHidden(opening) || attributeNamed(opening, NAME_ATTRIBUTES);

const hasAltText = opening =>
    opening.attributes.some(
        attribute =>
            attribute.type === 'JSXAttribute' &&
            attribute.name.type === 'JSXIdentifier' &&
            attribute.name.name === 'alt' &&
            !(attribute.value && attribute.value.type === 'Literal' && attribute.value.value === '')
    );

const expressionMayCarryName = expression => {
    if (expression.type === 'JSXEmptyExpression') return false;
    if (expression.type === 'JSXElement' || expression.type === 'JSXFragment') return mayCarryName(expression);
    if (expression.type === 'Literal') return expression.value !== null && expression.value !== false;
    if (expression.type === 'ConditionalExpression') {
        return expressionMayCarryName(expression.consequent) || expressionMayCarryName(expression.alternate);
    }
    if (expression.type === 'LogicalExpression' && expression.operator === '&&') {
        return expressionMayCarryName(expression.right);
    }
    return true;
};

const mayCarryName = child => {
    if (child.type === 'JSXText') return child.value.trim() !== '';
    if (child.type === 'JSXExpressionContainer') return expressionMayCarryName(child.expression);
    if (child.type === 'JSXFragment') return child.children.some(mayCarryName);
    if (child.type === 'JSXElement') {
        if (isHidden(child.openingElement)) return false;
        if (elementName(child.openingElement) === 'img') return hasAltText(child.openingElement);
        if (attributeNamed(child.openingElement, NAME_ATTRIBUTES)) return true;
        return child.children.some(mayCarryName);
    }
    return false;
};

module.exports = {
    meta: {
        type: 'problem',
        docs: {
            description:
                'Reports a <button> whose content is only icons or images and that has no aria-label, aria-labelledby or title.',
        },
        schema: [
            {
                type: 'object',
                properties: { components: { type: 'array', items: { type: 'string' } } },
                additionalProperties: false,
            },
        ],
        messages: {
            unnamed:
                'This button shows only an icon, so it has no accessible name. Give it an `aria-label` from i18n, or use `IconButton` with a `label`.',
        },
    },
    create(context) {
        const buttons = new Set(['button', ...((context.options[0] && context.options[0].components) || [])]);
        return {
            JSXElement(node) {
                const opening = node.openingElement;
                if (!buttons.has(elementName(opening))) return;
                if (buttonIsNamedOrHidden(opening)) return;
                if (node.children.some(mayCarryName)) return;
                if (!node.children.some(child => child.type !== 'JSXText')) return;
                context.report({ node: opening, messageId: 'unnamed' });
            },
        };
    },
};

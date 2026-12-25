'use strict';

const words = value =>
    String(value)
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .split(/[^A-Za-z0-9]+/)
        .filter(Boolean)
        .map(word => word.toLowerCase());

const camel = value =>
    words(value)
        .map((word, index) => (index === 0 ? word : word[0].toUpperCase() + word.slice(1)))
        .join('');

const pascal = value => {
    const name = camel(value);
    return name[0].toUpperCase() + name.slice(1);
};

const kebab = value => words(value).join('-');

const requireName = (value, what) => {
    if (!value || !/^[A-Za-z][A-Za-z0-9-]*$/.test(value)) {
        throw new Error(`@chatic/tools: ${what} must start with a letter and hold letters, digits and dashes only`);
    }
    return value;
};

module.exports = { camel, pascal, kebab, requireName };

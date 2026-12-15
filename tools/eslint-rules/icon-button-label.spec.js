'use strict';

const { RuleTester } = require('eslint');

const rule = require('./icon-button-label');

const unnamed = { messageId: 'unnamed' };
const options = [{ components: ['Button'] }];

new RuleTester({
    languageOptions: {
        parser: require('@typescript-eslint/parser'),
        sourceType: 'module',
        parserOptions: { ecmaFeatures: { jsx: true } },
    },
}).run('icon-button-label', rule, {
    valid: [
        { name: 'text content names the button', code: `<button onClick={go}>Send</button>` },
        { name: 'a translated string names the button', code: `<button onClick={go}>{t('common.send')}</button>` },
        {
            name: 'an icon next to text',
            code: `<button onClick={go}><Plus /><span>{t('add')}</span></button>`,
        },
        { name: 'aria-label names an icon', code: `<button aria-label={t('common.close')}><X /></button>` },
        { name: 'aria-labelledby names an icon', code: `<button aria-labelledby="title"><X /></button>` },
        { name: 'title names an icon', code: `<button title="Close"><X /></button>` },
        { name: 'a spread may carry the name', code: `<button {...props}><X /></button>` },
        { name: 'a hidden button is out of the tree', code: `<button aria-hidden="true"><X /></button>` },
        { name: 'a visible label beside a hidden icon', code: `<button><X aria-hidden />{t('close')}</button>` },
        { name: 'an image with alt text', code: `<button><img src={src} alt={name} /></button>` },
        { name: 'a child with its own label', code: `<button><Avatar aria-label={name} /></button>` },
        { name: 'an empty button is left to its children at runtime', code: `<button className="x" />` },
        { name: 'a component not listed is not checked', code: `<Button><X /></Button>` },
        { name: 'a listed component with text', code: `<Button>{t('ok')}</Button>`, options },
    ],
    invalid: [
        { name: 'one icon', code: `<button onClick={go}><X size={20} /></button>`, errors: [unnamed] },
        { name: 'an svg', code: `<button><svg viewBox="0 0 1 1" /></button>`, errors: [unnamed] },
        { name: 'an image with empty alt', code: `<button><img src={src} alt="" /></button>`, errors: [unnamed] },
        {
            name: 'an icon nested in a wrapper',
            code: `<button><span className="icon"><X /></span></button>`,
            errors: [unnamed],
        },
        {
            name: 'an icon picked by a condition',
            code: `<button onClick={toggle}>{open ? <ChevronUp /> : <ChevronDown />}</button>`,
            errors: [unnamed],
        },
        {
            name: 'an icon shown behind &&',
            code: `<button onClick={toggle}>{busy && <Spinner />}<X /></button>`,
            errors: [unnamed],
        },
        {
            name: 'an icon hidden from the tree',
            code: `<button onClick={go}><X aria-hidden /></button>`,
            errors: [unnamed],
        },
        {
            name: 'an icon hidden with a string',
            code: `<button onClick={go}><X aria-hidden="true" /></button>`,
            errors: [unnamed],
        },
        {
            name: 'a spread on the icon names nothing',
            code: `<button><X {...iconProps} /></button>`,
            errors: [unnamed],
        },
        {
            name: 'a hidden child carrying a label names nothing',
            code: `<button><X aria-hidden aria-label="x" /></button>`,
            errors: [unnamed],
        },
        { name: 'a listed component', code: `<Button size="icon"><X /></Button>`, options, errors: [unnamed] },
    ],
});

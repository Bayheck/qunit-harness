var globals = require('globals');

module.exports = [
    {
        files: ['**/*.js'],

        rules: {
            'brace-style':                 [2, 'stroustrup', { allowSingleLine: false }],
            'eol-last':                    2,
            'indent':                      [2, 4],
            'key-spacing':                 [2, { align: 'value' }],
            'max-nested-callbacks':        [2, 3],
            'new-parens':                  2,
            'newline-after-var':           [2, 'always'],
            'no-lonely-if':                2,
            'no-mixed-spaces-and-tabs':    2,
            'no-multiple-empty-lines':     [2, { max: 2 }],
            'no-nested-ternary':           2,
            'no-unneeded-ternary':         2,
            'object-curly-spacing':        [2, 'always'],
            'operator-assignment':         [2, 'always'],
            'quotes':                      [2, 'single', { avoidEscape: true, allowTemplateLiterals: true }],
            'keyword-spacing':             2,
            'space-before-blocks':         [2, 'always'],
            'prefer-const':                2,
            'no-path-concat':              2,
            'no-undefined':                2,
            'curly':                       [2, 'multi-or-nest'],
            'no-else-return':              2,
            'one-var':                     [2, 'never'],
            'radix':                       2,
            'comma-dangle':                [2, 'never'],
            'no-extra-parens':             2,
            'new-cap':                     [2, { capIsNew: false }],
            'space-before-function-paren': [2, 'always'],
            'no-use-before-define':        [2, 'nofunc'],
            'no-multi-spaces':             [2, {
                exceptions: {
                    VariableDeclarator:   true,
                    AssignmentExpression: true
                }
            }]
        }
    },
    {
        files:   ['**/*.js'],
        ignores: ['test/tests/**'],

        languageOptions: {
            globals: globals.node
        }
    },
    {
        files: ['test/tests/**/*.js'],

        languageOptions: {
            globals: Object.assign({}, globals.browser, globals.jquery, {
                // NOTE: QUnit variables
                QUnit:       'writable',
                ok:          'writable',
                notOk:       'writable',
                strictEqual: 'writable',
                notEqual:    'writable',
                deepEqual:   'writable',
                test:        'writable',
                asyncTest:   'writable',
                throws:      'writable',
                eval:        'writable',
                expect:      'writable',
                start:       'writable',
                module:      'writable'
            })
        },

        rules: {
            'max-nested-callbacks': 0
        }
    },
    {
        files: ['test/tests/fixtures/**/*.js'],

        rules: {
            'newline-after-var': 0
        }
    }
];

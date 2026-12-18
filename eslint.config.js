// @ts-check
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

/** Front-end apps (React + Vite). */
const FRONT_FILES = ['apps/web/**/*.{ts,tsx}', 'apps/admin/**/*.{ts,tsx}'];

/** React Native belongs to apps/mobile only (D58). */
const REACT_NATIVE_OUTSIDE_MOBILE = {
  group: ['react-native', 'react-native/*', 'expo', 'expo-*', '@expo/*'],
  message: 'React Native and Expo are only allowed in apps/mobile (D58).',
};

/** D58: no style object written in the JSX (style, contentContainerStyle…): use StyleSheet.create. */
const INLINE_STYLE = {
  selector: 'JSXAttribute[name.name=/[sS]tyle$/] ObjectExpression',
  message: 'No inline style object: use StyleSheet.create with the theme (D58).',
};

/** D58: colors come from the theme (src/theme/), never written in a component. */
const COLOR_LITERAL = {
  selector: 'Literal[value=/^(#[0-9a-fA-F]{3,8}|rgba?\\(|hsla?\\()/]',
  message: 'No color literal outside src/theme/: use the theme (D58).',
};

export default defineConfig([
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/build/',
    '**/coverage/',
    '**/*.js',
    '**/*.cjs',
    '**/*.mjs',
  ]),

  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // `import { type X }` is kept as a side-effect import under verbatimModuleSyntax: it would make
      // Vite resolve the types-only @e-deep/shared at runtime and fail. Require `import type` instead.
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // Shared contracts are types only: they must be consumed with `import type`.
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@e-deep/shared',
              message: '@e-deep/shared is types-only: use `import type`.',
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },

  // packages/shared: no runtime code, no TS enums.
  {
    files: ['packages/shared/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          // Only type-level statements are allowed at the top level (no enum, const, function, class...).
          selector:
            'Program > :not(ExportNamedDeclaration[exportKind="type"], ExportAllDeclaration[exportKind="type"], ImportDeclaration[importKind="type"], TSTypeAliasDeclaration, TSInterfaceDeclaration)',
          message:
            '@e-deep/shared must only contain types (type / interface, `export type`). No runtime code, no enum.',
        },
        {
          // Ambient declarations (`export declare enum / const / function / class`) are not types either.
          selector:
            'TSEnumDeclaration, VariableDeclaration, FunctionDeclaration, TSDeclareFunction, ClassDeclaration, TSModuleDeclaration',
          message:
            '@e-deep/shared must only contain types: no enum, const, function, class or namespace.',
        },
      ],
    },
  },

  // API: `asDiverId` brands an id as the current diver's (D37). In production code, only the auth
  // context (`common/auth/auth-context.ts`) mints a `DiverId`, from a resolved session; the tests,
  // the dev seed and the operator commands may build one directly.
  {
    files: ['apps/api/src/**/*.ts'],
    ignores: [
      'apps/api/src/common/auth/auth-context.ts',
      'apps/api/src/common/auth/diver-id.ts',
      'apps/api/src/**/*.spec.ts',
      'apps/api/src/database/seeds/**',
      'apps/api/src/cli/**',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)diver-id$',
              importNames: ['asDiverId'],
              message:
                'A DiverId comes from @CurrentDiverId() only: asDiverId is reserved to the auth context, tests, seed and CLI.',
            },
          ],
        },
      ],
      // Nor by a type assertion, which would bypass the brand as silently.
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "TSAsExpression[typeAnnotation.typeName.name='DiverId'], TSTypeAssertion[typeAnnotation.typeName.name='DiverId']",
          message:
            'A DiverId comes from @CurrentDiverId() only: no `as DiverId` nor `<DiverId>` assertion.',
        },
      ],
    },
  },

  // React front-ends.
  {
    files: FRONT_FILES,
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
  },

  // shadcn/ui components are generated by the shadcn CLI and must not be edited by hand. They export
  // their cva variants next to the component (`buttonVariants`, `badgeVariants`), which only costs a
  // full reload instead of Fast Refresh when such a file changes.
  {
    files: ['apps/admin/src/components/ui/**/*.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },

  // Tailwind is allowed in apps/admin only (required by shadcn/ui); React Native in apps/mobile only
  // (D58).
  {
    files: ['apps/web/**/*.{ts,tsx}', 'packages/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['tailwindcss', 'tailwindcss/*', '@tailwindcss/*'],
              message: 'Tailwind is only allowed in apps/admin.',
            },
            REACT_NATIVE_OUTSIDE_MOBILE,
          ],
        },
      ],
    },
  },
  {
    files: ['apps/admin/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [REACT_NATIVE_OUTSIDE_MOBILE] }],
    },
  },

  // apps/mobile (D56, D57, D58): StyleSheet with values from @e-deep/design-tokens, no web styling,
  // no unencrypted storage, no network detection, no console (§9).
  {
    files: ['apps/mobile/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    rules: {
      'no-console': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react-dom', 'react-dom/*'],
              message: 'apps/mobile renders React Native, never the DOM (D58).',
            },
            {
              group: ['*.scss', '*.sass', '*.css'],
              message: 'apps/mobile styles with StyleSheet and the theme (D58).',
            },
            {
              group: ['tailwindcss', 'tailwindcss/*', '@tailwindcss/*'],
              message: 'Tailwind is only allowed in apps/admin.',
            },
            {
              group: ['@react-native-async-storage/*'],
              message:
                'No unencrypted storage: data lives in the SQLCipher database, secrets in SecureStore (D57).',
            },
            {
              group: ['@react-native-community/netinfo', 'expo-network'],
              message:
                'No network detection: sync runs on foreground, after a write and on pull-to-refresh (D56).',
            },
            {
              group: ['zod'],
              message: 'Responses are checked by the guards of @e-deep/client.',
            },
          ],
        },
      ],
      'no-restricted-syntax': ['error', INLINE_STYLE, COLOR_LITERAL],
    },
  },
  // The theme converts the design tokens: the only place where a color literal may appear. The app
  // config too: Expo evaluates it on its own and it cannot import @e-deep/design-tokens, so its few
  // colors are copied from the tokens there.
  {
    files: ['apps/mobile/src/theme/**/*.{ts,tsx}', 'apps/mobile/app.config.ts'],
    rules: {
      'no-restricted-syntax': ['error', INLINE_STYLE],
    },
  },

  // packages/client and packages/design-tokens (D47, D48, D50): runtime code shared by web, admin
  // and mobile, so neither React nor a
  // browser global. The tsconfig has no DOM: these rules also catch globals typed elsewhere
  // (`fetch`, `crypto`), which are injected instead. Placed after the Tailwind block, whose
  // `no-restricted-imports` it repeats (the last matching block wins).
  {
    files: ['packages/{client,design-tokens}/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...[
          'window',
          'document',
          'navigator',
          'location',
          'localStorage',
          'sessionStorage',
          'fetch',
          'crypto',
          'BroadcastChannel',
          'requestAnimationFrame',
        ].map((name) => ({
          name,
          message: `The front packages run in browsers and React Native: inject what it needs instead of ${name}.`,
        })),
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-*',
                'react/*',
                'react-dom/*',
                'react-native',
                'react-native/*',
              ],
              message:
                'The front packages hold no React code: hooks and components stay in each app.',
            },
            REACT_NATIVE_OUTSIDE_MOBILE,
            {
              group: ['@tanstack/*', 'react-router', 'react-router/*'],
              message:
                'The front packages depend on no front library: their wiring stays in each app.',
            },
            {
              group: ['tailwindcss', 'tailwindcss/*', '@tailwindcss/*'],
              message: 'Tailwind is only allowed in apps/admin.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MetaProperty[meta.name="import"]',
          message:
            'The front packages read no bundler variable (`import.meta`): take it as a parameter.',
        },
      ],
    },
  },

  // The API never imports the front packages (D47): their code targets browsers and React Native.
  // Repeats the global rule on @e-deep/shared, since the last matching block wins.
  {
    files: ['apps/api/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@e-deep/shared',
              message: '@e-deep/shared is types-only: use `import type`.',
              allowTypeImports: true,
            },
          ],
          patterns: [
            {
              group: [
                '@e-deep/client',
                '@e-deep/client/*',
                '@e-deep/design-tokens',
                '@e-deep/design-tokens/*',
              ],
              message: 'The API does not import the front packages (D47).',
            },
            REACT_NATIVE_OUTSIDE_MOBILE,
          ],
        },
      ],
    },
  },
]);

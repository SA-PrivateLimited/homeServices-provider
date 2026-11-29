module.exports = {
  root: true,
  extends: '@react-native',
  rules: {
    // Installed Prettier is 3.x. The React Native ESLint plugin still calls
    // prettier.resolveConfig.sync, which Prettier 3 removed.
    'prettier/prettier': 'off',
  },
  overrides: [
    {
      files: ['**/__tests__/**', 'jest.setup.js', 'jest.config.js'],
      env: {jest: true},
    },
  ],
};

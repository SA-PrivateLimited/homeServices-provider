module.exports = {
  preset: 'react-native',
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^sapvt-ltd-app-packages$':
      '<rootDir>/../../packages/saPvtLtdAppPackages/dist/index.js',
  },
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/'],
  modulePathIgnorePatterns: [
    '<rootDir>/android/',
    '<rootDir>/ios/',
    '<rootDir>/firebase/',
    '<rootDir>/functions/',
  ],
};

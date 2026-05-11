module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/src/__tests__/setup-env.ts'],
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  collectCoverageFrom: [
    'src/services/instagram.ts',
    '!src/**/*.d.ts',
    '!src/**/__tests__/**',
    '!src/services/llm-old.ts',
  ],
  coverageThreshold: {
    global: {
      branches: 30,
      functions: 60,
      lines: 55,
      statements: 55,
    },
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  verbose: true,
};

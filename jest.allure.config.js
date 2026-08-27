'use strict';

module.exports = {
  testEnvironment: 'allure-jest/node',
  testTimeout: 15000,
  verbose: true,
  setupFilesAfterEnv: ['<rootDir>/tools/allure-supertest.setup.js'],
};

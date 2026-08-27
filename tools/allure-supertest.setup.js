'use strict';

const supertest = require('supertest');

const originalEnd = supertest.Test.prototype.end;

function safeJson(value) {
  if (value === undefined) return null;
  try {
    JSON.stringify(value);
    return value;
  } catch {
    return String(value);
  }
}

function attachHttpDetails(request, response, error) {
  const requestDetails = {
    method: request.method,
    url: request.url,
    headers: request.header || {},
    body: safeJson(request._data),
  };

  const responseDetails = response
    ? {
        status: response.status,
        statusText: response.statusText || null,
        headers: response.headers || {},
        body: safeJson(response.body !== undefined ? response.body : response.text),
      }
    : {
        status: null,
        headers: {},
        body: null,
        error: error ? { name: error.name, message: error.message, code: error.code } : null,
      };

  Promise.all([
    global.allure.attachment('HTTP Request', JSON.stringify(requestDetails, null, 2), 'application/json'),
    global.allure.attachment('HTTP Response', JSON.stringify(responseDetails, null, 2), 'application/json'),
  ]).catch(() => undefined);
}

supertest.Test.prototype.end = function patchedEnd(callback) {
  return originalEnd.call(this, (error, response) => {
    try {
      attachHttpDetails(this, response, error);
    } catch {
      // Falha no anexo não altera o resultado do teste.
    }
    if (callback) callback(error, response);
  });
};

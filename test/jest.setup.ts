import { jest as jestGlobals } from '@jest/globals';

// Jest no expone el objeto `jest` como global cuando las pruebas se ejecutan
// como ESM. Los tests existentes del proyecto ya usan `jest.fn()` y
// `jest.clearAllMocks()`, así que lo publicamos una sola vez para conservar
// compatibilidad sin reescribir cada archivo de prueba.
Object.assign(globalThis, { jest: jestGlobals });

import type { NestExpressApplication } from '@nestjs/platform-express';
import { JSON_BODY_LIMIT } from '../src/configure-app';
import { createAuthTestApp, fakes, resetFakes, sameOrigin } from './support/auth-app';

// The explicit JSON limit of `configureApp` (D54) through the real pipeline: one JSON parser, at
// 100 kB; over it, a generic 413 that never quotes the parser nor the body.

/** `100kb` as body-parser reads it (`bytes`: 1 kb = 1 024 bytes). */
const LIMIT_BYTES = 100 * 1_024;
const MARKER = 'zq-limit-marker';

/** A JSON login body of exactly `size` bytes, starting with `MARKER` in its `email`. */
function jsonBodyOf(size: number): string {
  const skeleton = JSON.stringify({ email: MARKER, password: 'x' });
  const padded = JSON.stringify({
    email: `${MARKER}${'x'.repeat(size - skeleton.length)}`,
    password: 'x',
  });
  expect(Buffer.byteLength(padded)).toBe(size);
  return padded;
}

/** The part of an Express 5 application the parser check reads. */
interface ExpressRouterView {
  readonly router: { readonly stack: readonly { readonly name?: string }[] };
}

describe('JSON body limit (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createAuthTestApp({ secureCookies: false });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(resetFakes);

  it('is 100 kB', () => {
    expect(JSON_BODY_LIMIT).toBe('100kb');
  });

  it('413 payload-too-large just over the limit, generic and no-store, nothing done', async () => {
    const response = await sameOrigin(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(jsonBodyOf(LIMIT_BYTES + 1))
      .expect(413);

    expect(response.body).toStrictEqual({ statusCode: 413, code: 'payload-too-large' });
    expect(response.headers['cache-control']).toBe('no-store');
    // Neither body-parser's message nor anything sent.
    expect(response.text.toLowerCase()).not.toContain('entity too large');
    expect(response.text.toLowerCase()).not.toContain('limit');
    expect(response.text).not.toContain(MARKER);
    expect(response.text).not.toContain('xxxxxxxx');
    expect(fakes.authentication.loginDiver).not.toHaveBeenCalled();
  });

  it('parses a body just under the limit (then validated: not a 413)', async () => {
    const response = await sameOrigin(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(jsonBodyOf(LIMIT_BYTES - 1));

    expect(response.status).not.toBe(413);
    // Parsed: the validation reads the fields (the padded email is no email).
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'validation-failed' });
    expect(response.text).not.toContain(MARKER);
  });

  it('registers exactly one JSON parser (Nest adds none of its own)', () => {
    const instance: unknown = app.getHttpAdapter().getInstance();
    const { router } = instance as ExpressRouterView;

    expect(router.stack.filter((layer) => layer.name === 'jsonParser')).toHaveLength(1);
    expect(router.stack.filter((layer) => layer.name === 'urlencodedParser')).toHaveLength(1);
  });
});

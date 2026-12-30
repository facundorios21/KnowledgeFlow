import { environmentValidationSchema } from './env.validation';

const DEV_SECRET = 'change_this_internal_shared_secret_for_dev_mode';
const errorOf = (env: object) => environmentValidationSchema.validate(env).error?.message;

describe('environmentValidationSchema', () => {
  it('works without any setting in development', () => {
    expect(errorOf({})).toBeUndefined();
  });

  it.each([{}, { INTERNAL_SERVICE_SECRET: DEV_SECRET }])(
    'does not start in production with %j',
    (env) => {
      expect(errorOf({ NODE_ENV: 'production', ...env })).toContain('INTERNAL_SERVICE_SECRET');
    },
  );

  it('starts in production with its own secret', () => {
    const env = { NODE_ENV: 'production', INTERNAL_SERVICE_SECRET: 'x'.repeat(32) };
    expect(errorOf(env)).toBeUndefined();
  });
});

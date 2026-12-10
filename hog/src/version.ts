import pkg from '../package.json' with { type: 'json' }

// A build may set this with `bun build --define`. A local build or a run from source has none, so it
// reports the version in package.json.
declare const HOG_RELEASE_VERSION: string | undefined

export const VERSION: string = typeof HOG_RELEASE_VERSION === 'string' ? HOG_RELEASE_VERSION : pkg.version

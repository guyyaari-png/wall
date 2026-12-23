import * as greenhouse from './greenhouse.js';
import * as lever from './lever.js';
import * as ashby from './ashby.js';
import * as smartrecruiters from './smartrecruiters.js';
import * as comeet from './comeet.js';
import * as rafael from './custom/rafael.js';
import * as elbit from './custom/elbit.js';
import * as strauss from './custom/strauss.js';
import * as osem from './custom/osem.js';
import * as iai from './custom/iai.js';
import * as tower from './custom/tower.js';
import * as ness from './custom/ness.js';
import * as amazon from './custom/amazon.js';
import * as apple from './custom/apple.js';
import * as beersheva from './custom/beersheva.js';
import * as datagov from './datagov.js';
import * as html from './htmllist.js';

export const ADAPTERS = { greenhouse, lever, ashby, smartrecruiters, comeet, datagov, html };
export const READERS = { rafael, elbit, strauss, osem, iai, tower, ness, amazon, apple, beersheva };

/** Returns the module that reads a company's source, or null for link-only. */
export function adapterFor(source, { tryReaders = false } = {}) {
  if (!source) return null;
  if (source.type === 'custom') return READERS[source.reader] || null;
  if (source.type === 'link') return tryReaders && source.reader ? READERS[source.reader] || null : null;
  return ADAPTERS[source.type] || null;
}
